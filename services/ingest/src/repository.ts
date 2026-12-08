// TimescaleDB access (repository pattern). Every statement runs inside a transaction that sets
// app.current_org, so row-level security decides what is visible and writable (ADR-0005).
// [impl REQ-INGEST-003] [impl REQ-DB-003]
import pg from 'pg';
import type { TelemetryRow } from './decode.js';

export class TelemetryRepository {
  constructor(private readonly pool: pg.Pool) {}

  private async inOrg<T>(orgId: string, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.current_org', $1, true)", [orgId]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  deviceExists(orgId: string, deviceId: string): Promise<boolean> {
    return this.inOrg(orgId, async (c) => {
      const r = await c.query('SELECT 1 FROM iotp.devices WHERE org_id = $1 AND device_id = $2', [orgId, deviceId]);
      return r.rowCount === 1;
    });
  }

  /** Inserts rows grouped by org; duplicates (QoS 1 redelivery) are ignored. Returns rows written. */
  async insert(rows: TelemetryRow[]): Promise<number> {
    const byOrg = new Map<string, TelemetryRow[]>();
    for (const r of rows) byOrg.set(r.orgId, [...(byOrg.get(r.orgId) ?? []), r]);
    let written = 0;
    for (const [orgId, list] of byOrg) {
      written += await this.inOrg(orgId, async (c) => {
        const res = await c.query(
          `INSERT INTO iotp.telemetry (time, org_id, device_id, metric, value_num, value_bool, value_text, seq, boot)
           SELECT * FROM unnest($1::timestamptz[], $2::text[], $3::text[], $4::text[], $5::float8[], $6::bool[], $7::text[], $8::int8[], $9::int8[])
           ON CONFLICT (org_id, device_id, metric, time) DO NOTHING`,
          [
            list.map((r) => r.time),
            list.map((r) => r.orgId),
            list.map((r) => r.deviceId),
            list.map((r) => r.metric),
            list.map((r) => r.valueNum),
            list.map((r) => r.valueBool),
            list.map((r) => r.valueText),
            list.map((r) => r.seq),
            list.map((r) => r.boot),
          ],
        );
        return res.rowCount ?? 0;
      });
    }
    return written;
  }
}
