import { mkdtempSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDashboardServer } from '../../src/server.js';

const dir = mkdtempSync(join(tmpdir(), 'dash-'));
writeFileSync(join(dir, 'index.html'), '<h1>hi</h1>');
const calls: string[] = [];
let sinceCalls = 0;
const repo = {
  devices: async () => [{ deviceId: 'th-001', name: 'Sim', deviceType: 'sim-th-node' }],
  history: async (d: string, m: number, b: number) => (calls.push(`${d}/${m}/${b}`), [{ t: '2026-12-08T10:00:00.000Z', metric: 'temperature', v: 24 }]),
  since: async () => (++sinceCalls === 1 ? [{ t: '2026-12-08T10:00:05.000Z', metric: 'humidity', v: 55 }] : []),
};
const server = createDashboardServer(repo, { '/': { path: join(dir, 'index.html'), type: 'text/html' } }, 20);
let base = '';

beforeAll(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});

describe('dashboard server', () => {
  // [test REQ-DASH-001] [test REQ-DASH-003]
  it('TST-DASH-003 serves the page with a strict Content-Security-Policy', async () => {
    const res = await fetch(`${base}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<h1>hi</h1>');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });

  // [test REQ-DASH-001]
  it('TST-DASH-004 returns history with the bucket size', async () => {
    const body = await (await fetch(`${base}/api/history?device=th-001&minutes=15`)).json();
    expect(body).toMatchObject({ device: 'th-001', minutes: 15, bucketSeconds: 5, points: [{ metric: 'temperature', v: 24 }] });
    expect(calls).toContain('th-001/15/5');
  });

  // [test REQ-DASH-003]
  it('TST-DASH-005 answers 400 for bad input, 404 for unknown paths, 405 for writes', async () => {
    expect((await fetch(`${base}/api/history?device=../etc&minutes=15`)).status).toBe(400);
    expect((await fetch(`${base}/api/history?device=th-001&minutes=99999`)).status).toBe(400);
    expect((await fetch(`${base}/nope`)).status).toBe(404);
    expect((await fetch(`${base}/api/devices`, { method: 'POST' })).status).toBe(405);
  });

  // [test REQ-DASH-002]
  it('TST-DASH-006 streams new points over Server-Sent Events', async () => {
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/live?device=th-001`, { signal: ctrl.signal });
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    const reader = res.body!.getReader();
    let text = '';
    while (!text.includes('data:')) text += new TextDecoder().decode((await reader.read()).value);
    ctrl.abort();
    expect(text).toContain('"humidity"');
  });
});
