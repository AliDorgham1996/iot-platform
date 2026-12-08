// End-to-end checks for TimescaleDB and Node-RED in the running stack.
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { env } from './env.js';

describe('database', () => {
  // [test REQ-INFRA-001]
  it('TST-E2E-007 TimescaleDB is reachable with the TimescaleDB extension', async () => {
    const client = new pg.Client({ host: env('IOTP_E2E_DB_HOST', 'localhost'), port: 5432, user: 'postgres', password: env('IOTP_DB_PASSWORD'), database: 'iotp' });
    await client.connect();
    try {
      const { rows } = await client.query<{ extversion: string }>("select extversion from pg_extension where extname = 'timescaledb'");
      expect(rows[0]?.extversion).toBe('2.32.2');
    } finally {
      await client.end();
    }
  });
});

describe('node-red', () => {
  const base = env('IOTP_E2E_NODERED_URL', 'http://localhost:1880');

  // [test REQ-INFRA-004]
  it('TST-E2E-008 admin API requires login', async () => {
    const login = (await (await fetch(`${base}/auth/login`)).json()) as { type?: string };
    expect(login.type).toBe('credentials');
    expect((await fetch(`${base}/flows`)).status).toBe(401);
  });

  // [test REQ-INFRA-004]
  it('TST-E2E-009 admin login works and exec/file nodes are not installed', async () => {
    const tokenRes = await fetch(`${base}/auth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_id: 'node-red-admin', grant_type: 'password', scope: '*', username: 'admin', password: env('IOTP_NODERED_ADMIN_PASSWORD') }),
    });
    expect(tokenRes.status).toBe(200);
    const { access_token } = (await tokenRes.json()) as { access_token: string };
    const nodes = (await (await fetch(`${base}/nodes`, { headers: { authorization: `Bearer ${access_token}`, accept: 'application/json' } })).json()) as Array<{ types: string[] }>;
    const types = nodes.flatMap((n) => n.types);
    expect(types).toContain('mqtt in');
    expect(types).not.toContain('exec');
    expect(types).not.toContain('file');
  });
});
