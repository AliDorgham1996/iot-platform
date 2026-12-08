// End-to-end checks of telemetry storage, tenant isolation (RLS) and the demo dashboard.
import { deviceTopic } from '@iotp/contracts';
import mqtt, { type MqttClient } from 'mqtt';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEVICE, env, MQTT_URL, ORG } from './env.js';

const DB_HOST = env('IOTP_E2E_DB_HOST', 'localhost');
const DASH = env('IOTP_E2E_DASHBOARD_URL', 'http://localhost:8090');
const OTHER_ORG = 'e2e-other-org';
const OTHER_DEV = 'e2e-dev-1';

const db = (user: string, password: string) => new pg.Client({ host: DB_HOST, port: 5432, database: 'iotp', user, password });
const admin = db('postgres', env('IOTP_DB_PASSWORD'));
const reader = db('iotp_reader', env('IOTP_DB_READER_PASSWORD'));
const ingest = db('iotp_ingest', env('IOTP_DB_INGEST_PASSWORD'));
let device: MqttClient;
let viewer: MqttClient;

async function asOrg(c: pg.Client, org: string | null, sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  await c.query('BEGIN');
  try {
    if (org !== null) await c.query("SELECT set_config('app.current_org', $1, true)", [org]);
    const r = await c.query(sql, params);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  }
}

async function waitForRow(ts: string, timeoutMs: number): Promise<number | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const r = await asOrg(reader, ORG, 'SELECT count(*)::int AS n FROM iotp.telemetry WHERE device_id = $1 AND time = $2', [DEVICE, ts]);
    if (r.rows[0].n > 0) return Date.now() - start;
    await new Promise((res) => setTimeout(res, 25));
  }
  return null;
}

beforeAll(async () => {
  await Promise.all([admin.connect(), reader.connect(), ingest.connect()]);
  // A second tenant with one device and one reading, created as the migration superuser.
  await admin.query(`INSERT INTO iotp.orgs (org_id, name) VALUES ($1, 'E2E other') ON CONFLICT DO NOTHING`, [OTHER_ORG]);
  await admin.query(`INSERT INTO iotp.devices (org_id, device_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [OTHER_ORG, OTHER_DEV]);
  await admin.query(
    `INSERT INTO iotp.telemetry (time, org_id, device_id, metric, value_num, seq, boot) VALUES (now(), $1, $2, 'temperature', 99, 0, 1) ON CONFLICT DO NOTHING`,
    [OTHER_ORG, OTHER_DEV],
  );
  device = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5, clientId: `e2e-store-${process.pid}`, username: DEVICE, password: env('IOTP_SIM_MQTT_PASSWORD') });
  viewer = await mqtt.connectAsync(MQTT_URL, { protocolVersion: 5, clientId: `e2e-dl-${process.pid}`, username: 'dev-viewer', password: env('IOTP_MQTT_VIEWER_PASSWORD') });
});

afterAll(async () => {
  // Remove the test readings (boot 98/99) so they do not show up in the demo chart.
  await admin.query('DELETE FROM iotp.telemetry WHERE org_id = $1 AND device_id = $2 AND boot IN (98, 99)', [ORG, DEVICE]);
  await admin.query('DELETE FROM iotp.telemetry WHERE org_id = $1', [OTHER_ORG]);
  await admin.query('DELETE FROM iotp.devices WHERE org_id = $1', [OTHER_ORG]);
  await admin.query('DELETE FROM iotp.orgs WHERE org_id = $1', [OTHER_ORG]);
  await Promise.all([admin.end(), reader.end(), ingest.end(), device.endAsync(), viewer.endAsync()]);
});

describe('telemetry storage', () => {
  // [test REQ-INGEST-001] [test REQ-INGEST-003] [test REQ-DB-001]
  it('TST-E2E-010 published telemetry is stored, p95 publish-to-row under 1 s', async () => {
    const latencies: number[] = [];
    for (let i = 0; i < 20; i++) {
      const ts = new Date(Date.now() - 60_000 + i).toISOString();
      const sent = Date.now();
      await device.publishAsync(deviceTopic(ORG, DEVICE, 'telemetry'), JSON.stringify({ v: 1, ts, seq: 900_000 + i, boot: 99, fw: '0.1.0', metrics: { temperature: 20 + i / 10, humidity: 50 } }), { qos: 1 });
      const waited = await waitForRow(ts, 3000);
      expect(waited, `row for ${ts} not stored`).not.toBeNull();
      latencies.push(Date.now() - sent);
    }
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.ceil(latencies.length * 0.95) - 1]!;
    console.log(`publish-to-row latency p50=${latencies[9]} ms p95=${p95} ms`);
    expect(p95).toBeLessThan(1000);
  });

  // [test REQ-DB-002]
  it('TST-E2E-011 a redelivered message is stored once', async () => {
    const ts = new Date(Date.now() - 120_000).toISOString();
    const msg = JSON.stringify({ v: 1, ts, seq: 1, boot: 98, fw: '0.1.0', metrics: { temperature: 21 } });
    await device.publishAsync(deviceTopic(ORG, DEVICE, 'telemetry'), msg, { qos: 1 });
    await device.publishAsync(deviceTopic(ORG, DEVICE, 'telemetry'), msg, { qos: 1 });
    expect(await waitForRow(ts, 3000)).not.toBeNull();
    await new Promise((r) => setTimeout(r, 500));
    const r = await asOrg(reader, ORG, 'SELECT count(*)::int AS n FROM iotp.telemetry WHERE device_id = $1 AND time = $2', [DEVICE, ts]);
    expect(r.rows[0].n).toBe(1);
  });

  // [test REQ-INGEST-002]
  it('TST-E2E-012 an invalid message goes to the dead-letter topic and is not stored', async () => {
    const got = new Promise<{ reason: string }>((resolve) => viewer.on('message', (_t, p) => resolve(JSON.parse(p.toString()))));
    await viewer.subscribeAsync('sys/dead-letter/ingest', { qos: 0 });
    const ts = new Date(Date.now() - 180_000).toISOString();
    await device.publishAsync(deviceTopic(ORG, DEVICE, 'telemetry'), JSON.stringify({ v: 1, ts, seq: 1, boot: 1, fw: '0.1.0', metrics: { temperature: 21 }, orgId: 'other' }), { qos: 1 });
    expect((await got).reason).toBe('schema');
    expect(await waitForRow(ts, 800)).toBeNull();
  });
});

describe('tenant isolation (row-level security)', () => {
  // [test REQ-DB-003]
  it('TST-E2E-013 without an org, service roles see nothing', async () => {
    for (const c of [reader, ingest]) {
      for (const table of ['orgs', 'devices', 'telemetry']) {
        const r = await asOrg(c, null, `SELECT count(*)::int AS n FROM iotp.${table}`);
        expect(r.rows[0].n, table).toBe(0);
      }
    }
  });

  // [test REQ-DB-003]
  it('TST-E2E-014 each org sees only its own rows', async () => {
    const mine = await asOrg(reader, ORG, 'SELECT DISTINCT org_id FROM iotp.telemetry');
    expect(mine.rows.map((r) => r.org_id)).toEqual([ORG]);
    const other = await asOrg(reader, OTHER_ORG, 'SELECT DISTINCT org_id, device_id FROM iotp.telemetry');
    expect(other.rows).toEqual([{ org_id: OTHER_ORG, device_id: OTHER_DEV }]);
    const devs = await asOrg(reader, ORG, 'SELECT device_id FROM iotp.devices WHERE device_id = $1', [OTHER_DEV]);
    expect(devs.rowCount).toBe(0);
  });

  // [test REQ-DB-003] [test REQ-DB-004]
  it('TST-E2E-015 ingest cannot write into another org, reader cannot write at all', async () => {
    await expect(
      asOrg(ingest, ORG, `INSERT INTO iotp.telemetry (time, org_id, device_id, metric, value_num, seq, boot) VALUES (now(), $1, $2, 'temperature', 1, 0, 1)`, [OTHER_ORG, OTHER_DEV]),
    ).rejects.toThrow(/row-level security/);
    await expect(asOrg(ingest, ORG, 'DELETE FROM iotp.telemetry')).rejects.toThrow(/permission denied/);
    await expect(asOrg(reader, ORG, 'DELETE FROM iotp.telemetry')).rejects.toThrow(/permission denied/);
    const roles = await admin.query("SELECT rolname, rolbypassrls, rolsuper FROM pg_roles WHERE rolname IN ('iotp_ingest', 'iotp_reader') ORDER BY 1");
    expect(roles.rows).toEqual([
      { rolname: 'iotp_ingest', rolbypassrls: false, rolsuper: false },
      { rolname: 'iotp_reader', rolbypassrls: false, rolsuper: false },
    ]);
  });
});

describe('schema and service identities', () => {
  // [test REQ-DB-001] [test REQ-DB-005]
  it('TST-E2E-017 migrations are recorded once and telemetry is a hypertable with retention', async () => {
    const mig = await admin.query('SELECT version, count(*)::int AS n FROM public.schema_migrations GROUP BY version ORDER BY version');
    expect(mig.rows.length).toBeGreaterThan(0);
    expect(mig.rows.every((r: { n: number }) => r.n === 1)).toBe(true);
    expect(mig.rows[0].version).toMatch(/^0001_/);
    const ht = await admin.query("SELECT count(*)::int AS n FROM timescaledb_information.hypertables WHERE hypertable_schema = 'iotp' AND hypertable_name = 'telemetry'");
    expect(ht.rows[0].n).toBe(1);
    const job = await admin.query(
      "SELECT config->>'drop_after' AS drop_after FROM timescaledb_information.jobs WHERE proc_name = 'policy_retention' AND hypertable_name = 'telemetry'",
    );
    expect(job.rows[0]?.drop_after).toMatch(/30 days/);
  });

  // [test REQ-INGEST-006]
  it('TST-E2E-018 svc-ingest cannot read all topics or publish telemetry', async () => {
    const svc = await mqtt.connectAsync(MQTT_URL, {
      protocolVersion: 5,
      clientId: `e2e-svc-ingest-${process.pid}`,
      username: 'svc-ingest',
      password: env('IOTP_INGEST_MQTT_PASSWORD'),
    });
    try {
      await expect(svc.subscribeAsync('org/#', { qos: 1 })).rejects.toThrow(/Not authorized/i);
      await expect(svc.publishAsync(deviceTopic(ORG, DEVICE, 'telemetry'), '{}', { qos: 1 })).rejects.toThrow(/Not authorized/i);
    } finally {
      await svc.endAsync();
    }
  });
});

describe('demo dashboard', () => {
  // [test REQ-DASH-001] [test REQ-DASH-004]
  it('TST-E2E-016 shows only its own org and returns stored history', async () => {
    const devices = (await (await fetch(`${DASH}/api/devices`)).json()) as Array<{ deviceId: string }>;
    expect(devices.map((d) => d.deviceId)).toContain(DEVICE);
    expect(devices.map((d) => d.deviceId)).not.toContain(OTHER_DEV);
    const hist = (await (await fetch(`${DASH}/api/history?device=${DEVICE}&minutes=15`)).json()) as { points: Array<{ metric: string }> };
    expect(hist.points.some((p) => p.metric === 'temperature')).toBe(true);
    const page = await fetch(`${DASH}/`);
    expect(page.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(await page.text()).toContain('id="chart"');
  });
});
