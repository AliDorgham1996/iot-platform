// End-to-end checks of digital inputs: the simulated door contact is stored and shown with its changes.
import { deviceTopic } from '@iotp/contracts';
import mqtt from 'mqtt';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEVICE, env, MQTT_URL, ORG } from './env.js';

const DASH = env('IOTP_E2E_DASHBOARD_URL', 'http://localhost:8090');
const admin = new pg.Client({ host: env('IOTP_E2E_DB_HOST', 'localhost'), port: 5432, database: 'iotp', user: 'postgres', password: env('IOTP_DB_PASSWORD') });
const TEST_BOOT = 97;

interface Inputs {
  current: Array<{ metric: string; value: boolean; at: string }>;
  changes: Array<{ t: string; metric: string; value: boolean }>;
}
const inputs = async (): Promise<Inputs> => (await (await fetch(`${DASH}/api/inputs?device=${DEVICE}`)).json()) as Inputs;

beforeAll(() => admin.connect());
afterAll(async () => {
  await admin.query('DELETE FROM iotp.telemetry WHERE org_id = $1 AND device_id = $2 AND boot = $3', [ORG, DEVICE, TEST_BOOT]);
  await admin.end();
});

describe('digital inputs', () => {
  // [test REQ-SIM-008]
  it('TST-E2E-024 the simulator reports the door contact as a boolean that is stored', async () => {
    const start = Date.now();
    let row: { value_bool: boolean } | undefined;
    while (!row && Date.now() - start < 15_000) {
      const r = await admin.query(
        "SELECT value_bool FROM iotp.telemetry WHERE org_id = $1 AND device_id = $2 AND metric = 'door_open' AND time > now() - interval '15 seconds' LIMIT 1",
        [ORG, DEVICE],
      );
      row = r.rows[0] as { value_bool: boolean } | undefined;
      if (!row) await new Promise((res) => setTimeout(res, 500));
    }
    expect(typeof row?.value_bool).toBe('boolean');
  }, 20_000);

  // [test REQ-DASH-007]
  it('TST-E2E-025 the dashboard shows the current door state and each change', async () => {
    const before = await inputs();
    const latest = before.current.find((c) => c.metric === 'door_open');
    expect(latest).toBeDefined();
    // Two readings right after the latest stored one: flipped, then back. Both are changes.
    const t1 = new Date(new Date(latest!.at).getTime() + 1).toISOString();
    const t2 = new Date(new Date(latest!.at).getTime() + 2).toISOString();
    const dev = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5, clientId: `e2e-io-${process.pid}`, username: DEVICE, password: env('IOTP_SIM_MQTT_PASSWORD') });
    for (const [ts, seq, value] of [[t1, 0, !latest!.value], [t2, 1, latest!.value]] as const) {
      const msg = { v: 1, ts, seq, boot: TEST_BOOT, fw: '0.0.0-e2e', metrics: { door_open: value } };
      await dev.publishAsync(deviceTopic(ORG, DEVICE, 'telemetry'), JSON.stringify(msg), { qos: 1 });
    }
    await dev.endAsync();
    const start = Date.now();
    let after = await inputs();
    while (!after.changes.some((c) => c.t === t2) && Date.now() - start < 10_000) {
      await new Promise((res) => setTimeout(res, 300));
      after = await inputs();
    }
    expect(after.changes).toContainEqual({ t: t1, metric: 'door_open', value: !latest!.value });
    expect(after.changes).toContainEqual({ t: t2, metric: 'door_open', value: latest!.value });
  }, 20_000);
});
