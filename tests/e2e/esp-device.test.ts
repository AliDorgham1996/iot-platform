// End-to-end checks of the real ESP32 board's onboarding (configuration only, REQ-INFRA-008):
// its broker identity, its ACL, and that its telemetry is stored like the simulator's.
// The board itself is not needed: the test speaks as it, with the payload the firmware builds.
import { deviceTopic } from '@iotp/contracts';
import mqtt, { type IClientOptions, type MqttClient } from 'mqtt';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { DEVICE, env, MQTT_URL, ORG } from './env.js';

const DASH = env('IOTP_E2E_DASHBOARD_URL', 'http://localhost:8090');

const ESP = env('IOTP_ESP_DEVICE_ID', 'esp-001');
const reader = new pg.Client({ host: env('IOTP_E2E_DB_HOST', 'localhost'), port: 5432, database: 'iotp', user: 'iotp_reader', password: env('IOTP_DB_READER_PASSWORD') });
const clients: MqttClient[] = [];

function connect(opts: IClientOptions): Promise<MqttClient> {
  return new Promise((resolve, reject) => {
    const c = mqtt.connect(MQTT_URL, { protocolVersion: 5, reconnectPeriod: 0, connectTimeout: 5000, ...opts });
    clients.push(c);
    c.once('connect', () => resolve(c));
    c.once('error', reject);
  });
}
const asEsp = () => connect({ clientId: `${ORG}.${ESP}`, username: ESP, password: env('IOTP_ESP_MQTT_PASSWORD') });

afterAll(async () => {
  await Promise.all(clients.splice(0).map((c) => c.endAsync(true)));
  await reader.end();
});

describe('real ESP32 board onboarding', () => {
  // [test REQ-INFRA-008]
  it('TST-E2E-029 the board is registered and its telemetry is stored', async () => {
    await reader.connect();
    await reader.query('BEGIN');
    await reader.query("SELECT set_config('app.current_org', $1, true)", [ORG]);
    const dev = await reader.query('SELECT name FROM iotp.devices WHERE device_id = $1', [ESP]);
    await reader.query('COMMIT');
    expect(dev.rows[0]?.name).toBe('ESP32 demo node');

    const esp = await asEsp();
    const ts = new Date(Date.now() - 1000).toISOString();
    // Same shape as the firmware's telemetry (firmware/tests/unit TST-FW-007).
    const payload = { v: 1, ts, seq: 0, boot: 1, fw: '0.1.0', metrics: { temperature: 23, humidity: 41, motion: true, led_on: false, led_brightness: 0 } };
    await esp.publishAsync(deviceTopic(ORG, ESP, 'telemetry'), JSON.stringify(payload), { qos: 1 });

    let rows = 0;
    for (let i = 0; i < 80 && rows < 5; i++) {
      await new Promise((r) => setTimeout(r, 50));
      await reader.query('BEGIN');
      await reader.query("SELECT set_config('app.current_org', $1, true)", [ORG]);
      const r = await reader.query('SELECT count(*)::int AS n FROM iotp.telemetry WHERE device_id = $1 AND time = $2', [ESP, ts]);
      await reader.query('COMMIT');
      rows = r.rows[0].n as number;
    }
    expect(rows).toBe(5);
  });

  // [test REQ-INFRA-008] [test REQ-INFRA-003]
  it('TST-E2E-030 the board may not publish as the simulator or read other commands; a wrong password is refused', async () => {
    const esp = await asEsp();
    const spoof = esp.publishAsync(deviceTopic(ORG, DEVICE, 'telemetry'), JSON.stringify({ v: 1, seq: 0, boot: 1, fw: '0.1.0', metrics: { temperature: 99 } }), { qos: 1 });
    await expect(spoof).rejects.toThrow(/Not authorized/i);
    // MQTT 5 SUBACK reason 135 "Not authorized"; mqtt.js rejects the promise for it.
    await expect(esp.subscribeAsync(deviceTopic(ORG, DEVICE, 'cmd'), { qos: 1 })).rejects.toThrow(/not authorized/i);
    await expect(connect({ clientId: 'e2e-esp-bad', username: ESP, password: 'wrong-password' })).rejects.toThrow();
  });

  // [test REQ-CMD-012] [test REQ-DASH-009] [test REQ-DB-009]
  it('TST-E2E-031 the dashboard drives the board with its own commands (led.set, brightness.set) and shows its channels', async () => {
    const devices = (await (await fetch(`${DASH}/api/devices`)).json()) as Array<{ deviceId: string; deviceType: string; channels: Array<{ name: string }> }>;
    const row = devices.find((d) => d.deviceId === ESP);
    expect(row?.deviceType).toBe('esp32-demo-node');
    expect(row?.channels.map((c) => c.name)).toEqual(['temperature', 'humidity', 'motion', 'led_on', 'led_brightness']);
    expect(devices.find((d) => d.deviceId === DEVICE)?.deviceType).toBe('sim-th-node');

    // Act as the board: answer every command with SUCCEEDED, like the firmware.
    const esp = await asEsp();
    const got: Array<{ name: string; params: Record<string, unknown> }> = [];
    esp.on('message', (_t, buf) => {
      const cmd = JSON.parse(buf.toString()) as { id: string; name: string; params: Record<string, unknown> };
      got.push({ name: cmd.name, params: cmd.params });
      void esp.publishAsync(deviceTopic(ORG, ESP, 'cmd/ack'), JSON.stringify({ v: 1, id: cmd.id, state: 'SUCCEEDED', ts: new Date().toISOString() }), { qos: 1 });
    });
    await esp.subscribeAsync(deviceTopic(ORG, ESP, 'cmd'), { qos: 1 });

    const post = (channel: string, value: unknown) =>
      fetch(`${DASH}/api/output?device=${ESP}&channel=${channel}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value }) });
    expect((await post('led_on', true)).status).toBe(202);
    expect((await post('led_brightness', 40)).status).toBe(202);
    expect((await post('relay_on', true)).status).toBe(404); // the simulator's output, not the board's
    expect((await post('led_brightness', 101)).status).toBe(400);

    for (let i = 0; i < 60 && got.length < 2; i++) await new Promise((r) => setTimeout(r, 50));
    expect(got).toEqual([{ name: 'led.set', params: { on: true } }, { name: 'brightness.set', params: { value: 40 } }]);

    let view: { declared: Array<{ name: string }>; commands: Array<{ name: string; state: string }> } = { declared: [], commands: [] };
    for (let i = 0; i < 60; i++) {
      view = (await (await fetch(`${DASH}/api/state?device=${ESP}`)).json()) as typeof view;
      if (view.commands.slice(0, 2).every((c) => c.state === 'SUCCEEDED')) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(view.declared.map((c) => c.name)).toEqual(['led_on', 'led_brightness']);
    expect(view.commands.slice(0, 2).map((c) => [c.name, c.state])).toEqual([['brightness.set', 'SUCCEEDED'], ['led.set', 'SUCCEEDED']]);
  });
});
