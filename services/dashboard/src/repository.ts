// Read-only access as iotp_reader. Each query runs in a transaction that sets app.current_org,
// so row-level security limits it to the configured org (ADR-0005).
// [impl REQ-DASH-001] [impl REQ-DASH-002]
import pg from 'pg';

export interface Point {
  t: string;
  metric: string;
  v: number;
}

export class ReadRepository {
  constructor(
    private readonly pool: pg.Pool,
    private readonly orgId: string,
  ) {}

  private async inOrg<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      await client.query("SELECT set_config('app.current_org', $1, true)", [this.orgId]);
      const r = await fn(client);
      await client.query('COMMIT');
      return r;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  devices(): Promise<Array<{ deviceId: string; name: string }>> {
    return this.inOrg(async (c) => {
      const r = await c.query<{ device_id: string; name: string }>('SELECT device_id, name FROM iotp.devices ORDER BY device_id');
      return r.rows.map((x) => ({ deviceId: x.device_id, name: x.name }));
    });
  }

  /** Numeric metrics averaged per time bucket (TimescaleDB time_bucket). */
  history(deviceId: string, minutes: number, bucketSec: number): Promise<Point[]> {
    return this.inOrg(async (c) => {
      const r = await c.query<{ t: Date; metric: string; v: number }>(
        `SELECT time_bucket(make_interval(secs => $3), time) AS t, metric, avg(value_num) AS v
           FROM iotp.telemetry
          WHERE device_id = $1 AND time > now() - make_interval(mins => $2) AND value_num IS NOT NULL
          GROUP BY 1, 2 ORDER BY 1`,
        [deviceId, minutes, bucketSec],
      );
      return r.rows.map((x) => ({ t: x.t.toISOString(), metric: x.metric, v: Number(x.v) }));
    });
  }

  /** Raw numeric points newer than `after`, at most 500. */
  since(deviceId: string, after: Date): Promise<Point[]> {
    return this.inOrg(async (c) => {
      const r = await c.query<{ time: Date; metric: string; value_num: number }>(
        `SELECT time, metric, value_num FROM iotp.telemetry
          WHERE device_id = $1 AND time > $2 AND value_num IS NOT NULL
          ORDER BY time LIMIT 500`,
        [deviceId, after],
      );
      return r.rows.map((x) => ({ t: x.time.toISOString(), metric: x.metric, v: x.value_num }));
    });
  }
}
