// End-to-end checks of on/off commands: round trip, tenant isolation, expiry, catch-up, rejection.
import { randomUUID } from 'node:crypto';
import { deviceTopic } from '@iotp/contracts';
import mqtt from 'mqtt';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEVICE, env, MQTT_URL, ORG } from './env.js';

const DB_HOST = env('IOTP_E2E_DB_HOST', 'localhost');
const DASH = env('IOTP_E2E_DASHBOARD_URL', 'http://localhost:8090');
const CMD = env('IOTP_E2E_COMMAND_URL', 'http://localhost:8091');
const TOKEN = env('IOTP_COMMAND_API_TOKEN');
const OTHER_ORG = 'e2e-cmd-other-org';
const OTHER_DEV = 'e2e-cmd-dev';
const OFFLINE_DEV = 'e2e-offline';

const db = (user: string, password: string) => new pg.Client({ host: DB_HOST, port: 5432, database: 'iotp', user, password });
const admin = db('postgres', env('IOTP_DB_PASSWORD'));
const command = db('iotp_command', env('IOTP_DB_COMMAND_PASSWORD'));

interface CommandView { id: string; name: string; source: string; state: string; reason: string | null; params: { on?: boolean } }
interface StateView { desiredOn: boolean | null; reportedOn: boolean | null; online: boolean | null; commands: CommandView[] }

const relay = (on: unknown, device = DEVICE) =>
  fetch(`${DASH}/api/relay?device=${device}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on }) });
const state = async (device = DEVICE): Promise<StateView> => (await (await fetch(`${DASH}/api/state?device=${device}`)).json()) as StateView;
const api = (org: string, device: string, body: unknown) =>
  fetch(`${CMD}/v1/orgs/${org}/devices/${device}/relay`, {
    method: 'POST',
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

async function until<T>(fn: () => Promise<T>, ok: (v: T) => boolean, timeoutMs: number): Promise<T> {
  const start = Date.now();
  let last = await fn();
  while (!ok(last)) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out; last value: ${JSON.stringify(last)}`);
    await new Promise((r) => setTimeout(r, 250));
    last = await fn();
  }
  return last;
}

beforeAll(async () => {
  await Promise.all([admin.connect(), command.connect()]);
  await admin.query(`INSERT INTO iotp.orgs (org_id, name) VALUES ($1, 'E2E command other') ON CONFLICT DO NOTHING`, [OTHER_ORG]);
  await admin.query(`INSERT INTO iotp.devices (org_id, device_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [OTHER_ORG, OTHER_DEV]);
  // A registered device with no broker connection: its commands can only time out.
  await admin.query(`INSERT INTO iotp.devices (org_id, device_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [ORG, OFFLINE_DEV]);
});

afterAll(async () => {
  await relay(false).catch(() => undefined); // leave the demo relay off
  for (const [org, dev] of [[OTHER_ORG, OTHER_DEV], [ORG, OFFLINE_DEV]] as const) {
    await admin.query('DELETE FROM iotp.commands WHERE org_id = $1 AND device_id = $2', [org, dev]);
    await admin.query('DELETE FROM iotp.device_state WHERE org_id = $1 AND device_id = $2', [org, dev]);
    await admin.query('DELETE FROM iotp.desired_outputs WHERE org_id = $1 AND device_id = $2', [org, dev]);
    await admin.query('DELETE FROM iotp.telemetry WHERE org_id = $1 AND device_id = $2', [org, dev]);
    await admin.query('DELETE FROM iotp.devices WHERE org_id = $1 AND device_id = $2', [org, dev]);
  }
  await admin.query('DELETE FROM iotp.orgs WHERE org_id = $1', [OTHER_ORG]);
  await Promise.all([admin.end(), command.end()]);
});

describe('on/off commands', () => {
  // [test REQ-CMD-001] [test REQ-CMD-003] [test REQ-CMD-005] [test REQ-DASH-005] [test REQ-SIM-006] [test REQ-DB-006]
  it('TST-E2E-019 on and off from the dashboard reach the device, are acked and reported', async () => {
    for (const on of [true, false]) {
      const res = await relay(on);
      expect(res.status).toBe(202);
      const { id } = (await res.json()) as { id: string };
      const s = await until(state, (v) => v.commands.some((c) => c.id === id && c.state === 'SUCCEEDED') && v.reportedOn === on, 15_000);
      expect(s.desiredOn).toBe(on);
      expect(s.online).toBe(true);
      expect(s.commands.find((c) => c.id === id)).toMatchObject({ name: 'relay.set', source: 'user', params: { on } });
    }
    expect((await relay('toggle')).status).toBe(400);
  }, 40_000);

  // [test REQ-CMD-006] [test REQ-DB-007]
  it('TST-E2E-020 nobody can command a device of another org', async () => {
    expect((await api(OTHER_ORG, OTHER_DEV, { on: true })).status).toBe(403); // token is bound to the demo org
    expect((await api(ORG, OTHER_DEV, { on: true })).status).toBe(404); // other org's device is invisible
    expect((await relay(true, OTHER_DEV)).status).toBe(404);
    expect((await api(ORG, DEVICE, { on: true })).status).toBe(202);
    expect((await fetch(`${CMD}/v1/orgs/${ORG}/devices/${DEVICE}/relay`, { method: 'POST', body: '{"on":true}' })).status).toBe(401);
    // Database layer: even with SQL access, iotp_command cannot write into another org or delete.
    await command.query('BEGIN');
    await command.query("SELECT set_config('app.current_org', $1, true)", [ORG]);
    await expect(
      command.query(`INSERT INTO iotp.commands (id, org_id, device_id, name, params, source, expires_at) VALUES ($1, $2, $3, 'relay.set', '{"on":true}', 'user', now() + interval '30 s')`, [
        randomUUID(), OTHER_ORG, OTHER_DEV,
      ]),
    ).rejects.toThrow(/row-level security/);
    await command.query('ROLLBACK');
    await expect(command.query('DELETE FROM iotp.commands')).rejects.toThrow(/permission denied/);
    const flags = await admin.query("SELECT rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'iotp_command'");
    expect(flags.rows[0]).toEqual({ rolbypassrls: false, rolsuper: false });
    const other = await admin.query('SELECT count(*)::int AS n FROM iotp.commands WHERE org_id = $1', [OTHER_ORG]);
    expect(other.rows[0].n).toBe(0);
  }, 20_000);

  // [test REQ-CMD-004]
  it('TST-E2E-021 a command nobody answers becomes TIMED_OUT after its expiry, desired state is kept', async () => {
    const res = await relay(true, OFFLINE_DEV);
    expect(res.status).toBe(202);
    const { id, expiresAt } = (await res.json()) as { id: string; expiresAt: string };
    expect(new Date(expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(60_000);
    expect((await state(OFFLINE_DEV)).commands.find((c) => c.id === id)?.state).toBe('QUEUED');
    const s = await until(() => state(OFFLINE_DEV), (v) => v.commands.some((c) => c.id === id && c.state !== 'QUEUED'), 70_000);
    expect(s.commands.find((c) => c.id === id)).toMatchObject({ state: 'TIMED_OUT', reason: 'expired' });
    expect(s.desiredOn).toBe(true);
  }, 80_000);

  // [test REQ-CMD-007]
  it('TST-E2E-022 when the device announces online it gets the desired value again (catch-up)', async () => {
    const res = await relay(true);
    const { id } = (await res.json()) as { id: string };
    await until(state, (v) => v.commands.some((c) => c.id === id && c.state === 'SUCCEEDED'), 15_000);
    // Re-announce "online" as the device (as after a reconnect); the retained status stays "online".
    const known = new Set((await state()).commands.map((c) => c.id));
    const dev = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5, clientId: `e2e-cmd-dev-${process.pid}`, username: DEVICE, password: env('IOTP_SIM_MQTT_PASSWORD') });
    await dev.publishAsync(deviceTopic(ORG, DEVICE, 'status'), JSON.stringify({ v: 1, online: true }), { qos: 1, retain: true });
    await dev.endAsync();
    // Every desired output is re-sent (relay and, if set, the setpoint): look for the relay one.
    const isCatchUp = (c: CommandView) => !known.has(c.id) && c.source === 'reconcile' && c.name === 'relay.set' && c.state === 'SUCCEEDED';
    const s = await until(state, (v) => v.commands.some(isCatchUp), 15_000);
    expect(s.commands.find(isCatchUp)).toMatchObject({ params: { on: true } });
    expect(s.reportedOn).toBe(true);
  }, 40_000);

  // [test REQ-SIM-007] [test REQ-CMD-003]
  it('TST-E2E-023 the device rejects a toggle and the rejection with its reason is stored', async () => {
    const id = randomUUID();
    await command.query('BEGIN');
    await command.query("SELECT set_config('app.current_org', $1, true)", [ORG]);
    await command.query(`INSERT INTO iotp.commands (id, org_id, device_id, name, params, source, expires_at) VALUES ($1, $2, $3, 'relay.toggle', '{}', 'user', now() + interval '30 s')`, [
      id, ORG, DEVICE,
    ]);
    await command.query('COMMIT');
    const svc = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5, clientId: `e2e-svc-command-${process.pid}`, username: 'svc-command', password: env('IOTP_COMMAND_MQTT_PASSWORD') });
    try {
      const cmd = { v: 1, id, name: 'relay.toggle', params: {}, ts: new Date().toISOString() };
      await svc.publishAsync(deviceTopic(ORG, DEVICE, 'cmd'), JSON.stringify(cmd), { qos: 1, properties: { messageExpiryInterval: 30 } });
      const s = await until(state, (v) => v.commands.some((c) => c.id === id && c.state !== 'QUEUED'), 15_000);
      expect(s.commands.find((c) => c.id === id)).toMatchObject({ state: 'REJECTED', reason: 'unknown_command' });
      // [test REQ-CMD-009] svc-command cannot read or fake telemetry.
      await expect(svc.subscribeAsync('org/+/dev/+/telemetry', { qos: 1 })).rejects.toThrow(/Not authorized/i);
      await expect(svc.publishAsync(deviceTopic(ORG, DEVICE, 'telemetry'), '{}', { qos: 1 })).rejects.toThrow(/Not authorized/i);
    } finally {
      await svc.endAsync();
    }
  }, 30_000);
});
