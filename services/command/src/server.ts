// HTTP API of the command service. Every call needs a bearer token bound to one org.
// [impl REQ-CMD-005] [impl REQ-CMD-006] [impl REQ-CMD-010]
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { SLUG_PATTERN } from '@iotp/contracts';
import type { ApiClient } from './config.js';
import { authenticate, authorize, HttpError, parseOutputRequest, parseRelayRequest } from './model.js';
import type { CommandService } from './service.js';

const MAX_BODY = 1024;
const ROUTE = /^\/v1\/orgs\/([^/]+)\/devices\/([^/]+)(?:\/(relay)|\/outputs\/([^/]+))?$/;

type Api = Pick<CommandService, 'setRelay' | 'setOutput' | 'view'>;

async function readJson(req: IncomingMessage): Promise<unknown> {
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) throw new HttpError(415, 'content-type must be application/json');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new HttpError(413, 'body too large');
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'body is not JSON');
  }
}

export function createCommandServer(api: Api, clients: readonly ApiClient[]): Server {
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/healthz' && req.method === 'GET') return json(res, 200, { ok: true });
    const m = ROUTE.exec(url.pathname);
    if (!m) throw new HttpError(404, 'not found');
    const client = authenticate(req.headers.authorization, clients);
    const [, orgId = '', deviceId = '', relay, channel] = m;
    if (!SLUG_PATTERN.test(orgId) || !SLUG_PATTERN.test(deviceId)) throw new HttpError(400, 'org and device must be slugs');
    if (channel !== undefined && !/^[a-z][a-z0-9_]{0,31}$/.test(channel)) throw new HttpError(400, 'channel must be a metric name');
    authorize(client, orgId);
    if (relay && req.method === 'POST') {
      const on = parseRelayRequest(await readJson(req));
      return json(res, 202, await api.setRelay(orgId, deviceId, on));
    }
    if (channel && req.method === 'POST') {
      const value = parseOutputRequest(await readJson(req));
      return json(res, 202, await api.setOutput(orgId, deviceId, channel, value));
    }
    if (!relay && !channel && req.method === 'GET') return json(res, 200, await api.view(orgId, deviceId));
    throw new HttpError(405, 'method not allowed');
  }

  return createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      if (err instanceof HttpError) return json(res, err.status, { error: err.code });
      console.error(JSON.stringify({ level: 'error', component: 'command', msg: 'request failed', error: (err as Error).message }));
      if (!res.headersSent) json(res, 500, { error: 'internal error' });
      else res.end();
    });
  });
}
