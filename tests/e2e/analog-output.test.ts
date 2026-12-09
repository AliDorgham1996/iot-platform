// End-to-end checks of the analogue output (0 to 10 V setpoint) declared by the device type.
import { randomUUID } from 'node:crypto';
import { deviceTopic } from '@iotp/contracts';
import mqtt from 'mqtt';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEVICE, env, MQTT_URL, ORG } from './env.js';

const DASH = env('IOTP_E2E_DASHBOARD_URL', 'http://localhost:8090');
const db = (user: string, password: string) => new pg.Client({ host: env('IOTP_E2E_DB_HOST', 'localhost'), port: 5432, database: 'iotp', user, password });
const admin = db('postgres', env('IOTP_DB_PASSWORD'));
const command = db('iotp_command', env('IOTP_DB_COMMAND_PASSWORD'));

interface Output { channel: string; desired: number | boolean | null; reported: number | boolean | null }
interface View { outputs: Output[]; declared: Array<{ name: string; min?: number; max?: number; unit?: string }>; commands: Array<{ id: string; name: string; source: string; state: string; reason: string | null; params: Record<string, unknown> }> }

const setpoint = (value: unknown) =>
  fetch(`${DASH}/api/output?device=${DEVICE}&channel=setpoint`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value }) });
const view = async (): Promise<View> => (await (await fetch(`${DASH}/api/state?device=${DEVICE}`)).json()) as View;
const sp = (v: View) => v.outputs.find((o) => o.channel === 'setpoint');

async function until(ok: (v: View) => boolean, timeoutMs: number): Promise<View> {
  const start = Date.now();
  let v = await view();
  while (!ok(v)) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out; last: ${JSON.stringify(v).slice(0, 400)}`);
    await new Promise((r) => setTimeout(r, 250));
    v = await view();
  }
  return v;
}

beforeAll(async () => {
  await Promise.all([admin.connect(), command.connect()]);
});
afterAll(async () => {
  await setpoint(0).catch(() => undefined);
  await Promise.all([admin.end(), command.end()]);
});

describe('analogue output', () => {
  // [test REQ-CMD-010] [test REQ-SIM-009] [test REQ-DASH-008] [test REQ-DB-008]
  it('TST-E2E-026 a setpoint inside the declared range reaches the device and is reported back', async () => {
    const res = await setpoint(6.5);
    expect(res.status).toBe(202);
    const { id } = (await res.json()) as { id: string };
    const v = await until((x) => x.commands.some((c) => c.id === id && c.state === 'SUCCEEDED') && sp(x)?.reported === 6.5, 15_000);
    expect(sp(v)?.desired).toBe(6.5);
    expect(v.declared.find((d) => d.name === 'setpoint')).toMatchObject({ min: 0, max: 10, unit: 'V' });
    expect(v.commands.find((c) => c.id === id)).toMatchObject({ name: 'setpoint.set', params: { value: 6.5 } });
    const row = await admin.query("SELECT value_num FROM iotp.desired_outputs WHERE org_id = $1 AND device_id = $2 AND channel = 'setpoint'", [ORG, DEVICE]);
    expect(row.rows[0]).toEqual({ value_num: 6.5 });
    // RLS: the command role cannot write a desired value for a device of another org.
    await command.query('BEGIN');
    await command.query("SELECT set_config('app.current_org', $1, true)", [ORG]);
    await expect(
      command.query("INSERT INTO iotp.desired_outputs (org_id, device_id, channel, value_num) VALUES ('e2e-nobody', 'x1', 'setpoint', 1)"),
    ).rejects.toThrow(/row-level security|foreign key/);
    await command.query('ROLLBACK');
  }, 30_000);

  // [test REQ-CMD-010] [test REQ-SIM-009]
  it('TST-E2E-027 out-of-range values are refused by the service, and by the device if they get through', async () => {
    const before = (await view()).commands[0]?.id;
    for (const [value, reason] of [[10.5, 'out_of_range'], [-1, 'out_of_range'], [3.33, 'off_step'], ['5', 'bad_type']] as const) {
      const res = await setpoint(value);
      expect(res.status, String(value)).toBe(400);
      if (typeof value === 'number') expect(((await res.json()) as { error: string }).error).toBe(reason);
    }
    expect((await view()).commands[0]?.id).toBe(before); // nothing stored
    // Bypass the service (as svc-command): the device itself rejects 50 V.
    const id = randomUUID();
    await command.query('BEGIN');
    await command.query("SELECT set_config('app.current_org', $1, true)", [ORG]);
    await command.query(`INSERT INTO iotp.commands (id, org_id, device_id, name, params, source, expires_at) VALUES ($1, $2, $3, 'setpoint.set', '{"value":50}', 'user', now() + interval '30 s')`, [id, ORG, DEVICE]);
    await command.query('COMMIT');
    const svc = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5, clientId: `e2e-svc-ao-${process.pid}`, username: 'svc-command', password: env('IOTP_COMMAND_MQTT_PASSWORD') });
    await svc.publishAsync(deviceTopic(ORG, DEVICE, 'cmd'), JSON.stringify({ v: 1, id, name: 'setpoint.set', params: { value: 50 }, ts: new Date().toISOString() }), { qos: 1 });
    await svc.endAsync();
    const v = await until((x) => x.commands.some((c) => c.id === id && c.state !== 'QUEUED'), 15_000);
    expect(v.commands.find((c) => c.id === id)).toMatchObject({ state: 'REJECTED', reason: 'out_of_range' });
    expect(sp(v)?.reported).toBe(6.5);
  }, 30_000);

  // [test REQ-CMD-011]
  it('TST-E2E-028 catch-up re-sends the setpoint together with the relay when the device comes online', async () => {
    const known = new Set((await view()).commands.map((c) => c.id));
    const dev = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5, clientId: `e2e-ao-dev-${process.pid}`, username: DEVICE, password: env('IOTP_SIM_MQTT_PASSWORD') });
    await dev.publishAsync(deviceTopic(ORG, DEVICE, 'status'), JSON.stringify({ v: 1, online: true }), { qos: 1, retain: true });
    await dev.endAsync();
    const isCatchUp = (c: View['commands'][number]) => !known.has(c.id) && c.source === 'reconcile' && c.name === 'setpoint.set' && c.state === 'SUCCEEDED';
    const v = await until((x) => x.commands.some(isCatchUp), 15_000);
    expect(v.commands.find(isCatchUp)?.params).toEqual({ value: 6.5 });
  }, 30_000);
});
