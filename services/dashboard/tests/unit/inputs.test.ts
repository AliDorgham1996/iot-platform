import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDashboardServer } from '../../src/server.js';

const asked: string[][] = [];
const repo = {
  devices: async () => [],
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
const server = createDashboardServer(repo, {}, 1000, undefined, ['door_open']);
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
  it('TST-DASH-009 returns the current digital inputs and their changes for the configured metrics', async () => {
    const body = await (await fetch(`${base}/api/inputs?device=th-001`)).json();
    expect(body).toMatchObject({ device: 'th-001', current: [{ metric: 'door_open', value: true }], changes: [{ metric: 'door_open', value: true }] });
    expect(asked).toEqual([['door_open']]);
    expect((await fetch(`${base}/api/inputs?device=../x`)).status).toBe(400);
  });
});
