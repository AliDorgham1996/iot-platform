import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDashboardServer } from '../../src/server.js';

const asked: string[][] = [];
const repo = {
  devices: async () => [
    { deviceId: 'th-001', name: 'Sim', deviceType: 'sim-th-node' },
    { deviceId: 'esp-001', name: 'ESP', deviceType: 'esp32-demo-node' },
    { deviceId: 'odd-001', name: 'Odd', deviceType: 'no-such-type' },
  ],
  history: async () => [],
  since: async () => [],
  inputs: async (_d: string, metrics: string[]) => (
    asked.push(metrics),
    {
      current: [{ metric: 'door_open', value: true, at: '2026-12-08T10:00:05.000Z', since: '2026-12-08T10:00:01.000Z' }],
      changes: [{ t: '2026-12-08T10:00:01.000Z', metric: 'door_open', value: true }],
    }
  ),
};
const server = createDashboardServer(repo, {}, 1000, undefined);
let base = '';
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe('digital inputs API', () => {
  // [test REQ-DASH-007]
  it('TST-DASH-009 returns the current digital inputs and their changes for the device type\'s digital inputs', async () => {
    const body = await (await fetch(`${base}/api/inputs?device=th-001`)).json();
    expect(body).toMatchObject({ device: 'th-001', current: [{ metric: 'door_open', value: true }], changes: [{ metric: 'door_open', value: true }] });
    expect(asked).toEqual([['door_open']]);
    expect((await fetch(`${base}/api/inputs?device=../x`)).status).toBe(400);
  });

  // [test REQ-DASH-009]
  it('TST-DASH-011 each device gets its own channels: devices list the declaration, inputs follow it', async () => {
    const devices = (await (await fetch(`${base}/api/devices`)).json()) as Array<{ deviceId: string; deviceTypeTitle: string; channels: Array<{ name: string }> }>;
    expect(devices.map((d) => [d.deviceId, d.deviceTypeTitle, d.channels.map((c) => c.name)])).toEqual([
      ['th-001', 'Simulated T/H node', ['temperature', 'humidity', 'door_open', 'relay_on', 'setpoint']],
      ['esp-001', 'ESP32 demo node', ['temperature', 'humidity', 'motion', 'led_on', 'led_brightness']],
      ['odd-001', 'no-such-type', []],
    ]);
    asked.length = 0;
    await fetch(`${base}/api/inputs?device=esp-001`);
    expect(asked).toEqual([['motion']]);
    // Unknown device or unknown type: no inputs, and no query.
    expect(await (await fetch(`${base}/api/inputs?device=odd-001`)).json()).toEqual({ device: 'odd-001', current: [], changes: [] });
    expect(await (await fetch(`${base}/api/inputs?device=xx-404`)).json()).toEqual({ device: 'xx-404', current: [], changes: [] });
    expect(asked).toEqual([['motion']]);
  });
});
