import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCommandServer } from '../../src/server.js';

const TOKEN = 'k'.repeat(32);
const sent: Array<[string, string, unknown]> = [];
const res = (channel: string, value: boolean | number) => ({ id: 'x', state: 'QUEUED' as const, channel, value, expiresAt: 'e' });
const api = {
  setRelay: async (o: string, d: string, on: boolean) => (sent.push([o, d, on]), res('relay_on', on)),
  setOutput: async (o: string, d: string, c: string, v: unknown) => (sent.push([`${o}/${c}`, d, v]), res(c, v as number)),
  view: async () => ({ outputs: [], commands: [], online: true, deviceType: { name: 'sim-th-node', title: 'Sim' }, channels: [], declared: [], desiredOn: true, reportedOn: true }),
};
const server = createCommandServer(api, [{ name: 'dashboard', token: TOKEN, orgId: 'demo-org' }]);
let base = '';
beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

const post = (path: string, body: unknown, token = TOKEN, type = 'application/json') =>
  fetch(`${base}${path}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': type }, body: JSON.stringify(body) });

describe('command HTTP API', () => {
  // [test REQ-CMD-005] [test REQ-CMD-006]
  it('TST-CMD-013 needs a token, stays inside the token org and validates the body', async () => {
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
    expect((await post('/v1/orgs/demo-org/devices/th-001/relay', { on: true }, 'wrong'.repeat(8))).status).toBe(401);
    expect((await post('/v1/orgs/other-org/devices/th-001/relay', { on: true })).status).toBe(403);
    expect((await post('/v1/orgs/demo-org/devices/th-001/relay', { toggle: true })).status).toBe(400);
    expect((await post('/v1/orgs/demo-org/devices/th-001/relay', { on: true }, TOKEN, 'text/plain')).status).toBe(415);
    expect((await post('/v1/orgs/demo-org/devices/th-001/relay', { on: 'x'.repeat(2000) })).status).toBe(413);
    expect(sent).toEqual([]);
    const ok = await post('/v1/orgs/demo-org/devices/th-001/relay', { on: true });
    expect(ok.status).toBe(202);
    expect(sent).toEqual([['demo-org', 'th-001', true]]);
    const view = await fetch(`${base}/v1/orgs/demo-org/devices/th-001`, { headers: { authorization: `Bearer ${TOKEN}` } });
    expect(await view.json()).toMatchObject({ desiredOn: true, online: true });
  });

  // [test REQ-CMD-010]
  it('TST-CMD-016 sets any declared output through /outputs/{channel}', async () => {
    sent.length = 0;
    expect((await post('/v1/orgs/demo-org/devices/th-001/outputs/setpoint', { value: 4.2 })).status).toBe(202);
    expect((await post('/v1/orgs/demo-org/devices/th-001/outputs/Bad-Name', { value: 1 })).status).toBe(400);
    expect((await post('/v1/orgs/demo-org/devices/th-001/outputs/setpoint', { on: 1 })).status).toBe(400);
    expect((await post('/v1/orgs/other-org/devices/th-001/outputs/setpoint', { value: 1 })).status).toBe(403);
    expect(sent).toEqual([['demo-org/setpoint', 'th-001', 4.2]]);
  });
});
