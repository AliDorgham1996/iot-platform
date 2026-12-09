import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDashboardServer } from '../../src/server.js';

const sent: Array<[string, boolean]> = [];
const outputs: Array<[string, string, number | boolean]> = [];
const commands = {
  state: async (d: string) => ({ status: 200, body: { device: d, desiredOn: true } }),
  setRelay: async (d: string, on: boolean) => (sent.push([d, on]), { status: 202, body: { id: 'x', state: 'QUEUED' } }),
  setOutput: async (d: string, c: string, v: number | boolean) => (outputs.push([d, c, v]), { status: 202, body: { id: 'y', state: 'QUEUED' } }),
};
const repo = { devices: async () => [], history: async () => [], since: async () => [] };
const server = createDashboardServer(repo, {}, 1000, commands);
let base = '';
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const post = (body: unknown, headers: Record<string, string> = {}, device = 'th-001') =>
  fetch(`${base}/api/relay?device=${device}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

describe('dashboard relay control', () => {
  // [test REQ-DASH-005]
  it('TST-DASH-007 forwards explicit on/off and the device state to the command service', async () => {
    const res = await post({ on: false });
    expect(res.status).toBe(202);
    expect(sent).toEqual([['th-001', false]]);
    expect(await (await fetch(`${base}/api/state?device=th-001`)).json()).toEqual({ device: 'th-001', desiredOn: true });
  });

  // [test REQ-DASH-006]
  it('TST-DASH-008 refuses toggles, bad devices and cross-site requests', async () => {
    sent.length = 0;
    expect((await post({ toggle: true })).status).toBe(400);
    expect((await post({ on: true }, {}, '..%2Fx')).status).toBe(400);
    expect((await post({ on: true }, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await post({ on: true }, { origin: 'http://evil.example' })).status).toBe(403);
    expect((await fetch(`${base}/api/relay?device=th-001`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{"on":true}' })).status).toBe(400);
    expect(sent).toEqual([]);
  });

  // [test REQ-DASH-008]
  it('TST-DASH-010 forwards an analogue output value; bad channels, bodies and cross-site requests are refused', async () => {
    const out = (body: unknown, channel = 'setpoint', headers: Record<string, string> = {}) =>
      fetch(`${base}/api/output?device=th-001&channel=${channel}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    expect((await out({ value: 6.5 })).status).toBe(202);
    expect((await out({ value: '6' })).status).toBe(400);
    expect((await out({ value: 1, extra: 1 })).status).toBe(400);
    expect((await out({ value: 1 }, 'Bad%20Name')).status).toBe(400);
    expect((await out({ value: 1 }, 'setpoint', { origin: 'http://evil.example' })).status).toBe(403);
    expect(outputs).toEqual([['th-001', 'setpoint', 6.5]]);
  });
});
