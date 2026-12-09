// Small HTTP server: static page, JSON history and a Server-Sent Events live stream.
// No framework on purpose: this dashboard is temporary (ADR-0010).
// Cards and digital inputs follow each device's own type (ADR-0012).
// [impl REQ-DASH-001] [impl REQ-DASH-002] [impl REQ-DASH-003] [impl REQ-DASH-005] [impl REQ-DASH-006] [impl REQ-DASH-007] [impl REQ-DASH-008] [impl REQ-DASH-009]
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { getDeviceType, type Channel, type DeviceType } from '@iotp/device-types';
import type { CommandClient } from './command-client.js';
import { BadRequest, bucketSeconds, deviceParam, minutesParam } from './params.js';
import type { Point, ReadRepository } from './repository.js';

export interface StaticFile {
  path: string;
  type: string;
}

const SECURITY_HEADERS = {
  'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
};

type Reader = Pick<ReadRepository, 'devices' | 'history' | 'since'> & Partial<Pick<ReadRepository, 'inputs'>>;

const MAX_BODY = 256;

/** Browser requests from other sites must not switch devices (CSRF): same-origin JSON only. */
function assertSameOrigin(req: IncomingMessage): void {
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) throw new BadRequest('content-type must be application/json');
  const site = req.headers['sec-fetch-site'];
  if (site !== undefined && site !== 'same-origin') throw new Forbidden('cross-site request refused');
  const origin = req.headers.origin;
  if (origin !== undefined && origin !== `http://${req.headers.host ?? ''}`) throw new Forbidden('cross-origin request refused');
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  let raw = '';
  for await (const chunk of req) {
    raw += String(chunk);
    if (raw.length > MAX_BODY) throw new BadRequest('body too large');
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new BadRequest('body is not JSON');
  }
}

async function readOn(req: IncomingMessage): Promise<boolean> {
  const body = await readBody(req);
  const on = (body as { on?: unknown } | null)?.on;
  if (typeof on !== 'boolean' || Object.keys(body as object).length !== 1) throw new BadRequest('body must be {"on": true|false}');
  return on;
}

export class Forbidden extends Error {}

export function createDashboardServer(
  repo: Reader,
  files: Record<string, StaticFile>,
  livePollMs = 1000,
  commands?: CommandClient,
  typeByName: (name: string) => DeviceType = getDeviceType,
): Server {
  /** The device's declared channels, or none for an unknown device or device type. */
  const channelsOf = (typeName: string): { title: string; channels: Channel[] } => {
    try {
      const t = typeByName(typeName);
      return { title: t.title, channels: t.channels };
    } catch {
      return { title: typeName, channels: [] };
    }
  };

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  };

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/api/relay' && req.method === 'POST') {
      assertSameOrigin(req);
      const device = deviceParam(url.searchParams);
      const on = await readOn(req);
      if (!commands) return json(res, 503, { error: 'commands not configured' });
      const r = await commands.setRelay(device, on);
      return json(res, r.status, r.body);
    }
    if (url.pathname === '/api/output' && req.method === 'POST') {
      assertSameOrigin(req);
      const device = deviceParam(url.searchParams);
      const channel = url.searchParams.get('channel') ?? '';
      if (!/^[a-z][a-z0-9_]{0,31}$/.test(channel)) throw new BadRequest('channel must be a metric name');
      const body = await readBody(req);
      const value = (body as { value?: unknown } | null)?.value;
      if ((typeof value !== 'number' && typeof value !== 'boolean') || Object.keys(body as object).length !== 1) {
        throw new BadRequest('body must be {"value": number|boolean}');
      }
      if (!commands) return json(res, 503, { error: 'commands not configured' });
      // The range check is the command service's job (device-type declaration); errors are passed on.
      const r = await commands.setOutput(device, channel, value);
      return json(res, r.status, r.body);
    }
    if (req.method !== 'GET') return json(res, 405, { error: 'method not allowed' });

    const file = files[url.pathname];
    if (file) {
      res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': file.type });
      res.end(await readFile(file.path));
      return;
    }
    switch (url.pathname) {
      case '/healthz':
        return json(res, 200, { ok: true });
      case '/api/devices': {
        const rows = await repo.devices();
        return json(res, 200, rows.map((d) => {
          const t = channelsOf(d.deviceType);
          return { ...d, deviceTypeTitle: t.title, channels: t.channels };
        }));
      }
      case '/api/history': {
        const device = deviceParam(url.searchParams);
        const minutes = minutesParam(url.searchParams);
        const bucket = bucketSeconds(minutes);
        return json(res, 200, { device, minutes, bucketSeconds: bucket, points: await repo.history(device, minutes, bucket) });
      }
      case '/api/inputs': {
        const device = deviceParam(url.searchParams);
        if (!repo.inputs) return json(res, 503, { error: 'inputs not available' });
        const row = (await repo.devices()).find((d) => d.deviceId === device);
        const metrics = row ? channelsOf(row.deviceType).channels.filter((c) => c.kind === 'digital_in').map((c) => c.name) : [];
        if (!metrics.length) return json(res, 200, { device, current: [], changes: [] });
        return json(res, 200, { device, ...(await repo.inputs(device, metrics)) });
      }
      case '/api/state': {
        const device = deviceParam(url.searchParams);
        if (!commands) return json(res, 503, { error: 'commands not configured' });
        const r = await commands.state(device);
        return json(res, r.status, r.body);
      }
      case '/api/live':
        return live(deviceParam(url.searchParams), req, res);
      default:
        return json(res, 404, { error: 'not found' });
    }
  }

  function live(device: string, req: IncomingMessage, res: ServerResponse): void {
    res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': 'text/event-stream', connection: 'keep-alive' });
    let cursor = new Date();
    let busy = false;
    const timer = setInterval(() => {
      if (busy) return;
      busy = true;
      repo
        .since(device, cursor)
        .then((points: Point[]) => {
          const last = points.at(-1);
          if (last) {
            cursor = new Date(last.t);
            res.write(`data: ${JSON.stringify(points)}\n\n`);
          } else res.write(': keep-alive\n\n');
        })
        .catch(() => res.write('event: error\ndata: "query failed"\n\n'))
        .finally(() => (busy = false));
    }, livePollMs);
    req.on('close', () => clearInterval(timer));
  }

  return createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      if (err instanceof BadRequest) return json(res, 400, { error: err.message });
      if (err instanceof Forbidden) return json(res, 403, { error: err.message });
      console.error(JSON.stringify({ level: 'error', component: 'dashboard', msg: 'request failed', error: (err as Error).message }));
      if (!res.headersSent) json(res, 500, { error: 'internal error' });
      else res.end();
    });
  });
}
