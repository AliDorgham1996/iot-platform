// Read-only access as iotp_reader. Each query runs in a transaction that sets app.current_org,
// so row-level security limits it to the configured org (ADR-0005).
// [impl REQ-DASH-001] [impl REQ-DASH-002] [impl REQ-DASH-007]
import pg from 'pg';

export interface Point {
  t: string;
  metric: string;
  v: number;
}

export interface DeviceRow {
  deviceId: string;
  name: string;
  deviceType: string;
}

export interface DigitalInputs {
  /** Latest value per input, with the time of its last change (within 24 h). */
  current: Array<{ metric: string; value: boolean; at: string; since: string | null }>;
  /** Most recent changes first, at most 20, last 24 h. */
  changes: Array<{ t: string; metric: string; value: boolean }>;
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

  /** Registered devices of the org with their device type name (ADR-0012). [impl REQ-DASH-009] */
  devices(): Promise<DeviceRow[]> {
    return this.inOrg(async (c) => {
      const r = await c.query<{ device_id: string; name: string; device_type: string }>(
        'SELECT device_id, name, device_type FROM iotp.devices ORDER BY device_id',
      );
      return r.rows.map((x) => ({ deviceId: x.device_id, name: x.name, deviceType: x.device_type }));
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

  /** Digital inputs (boolean metrics): current value and the recent changes. */
  inputs(deviceId: string, metrics: string[]): Promise<DigitalInputs> {
    return this.inOrg(async (c) => {
      const cur = await c.query<{ metric: string; value_bool: boolean; time: Date }>(
        `SELECT DISTINCT ON (metric) metric, value_bool, time FROM iotp.telemetry
          WHERE device_id = $1 AND metric = ANY($2) AND value_bool IS NOT NULL AND time > now() - interval '1 day'
          ORDER BY metric, time DESC`,
        [deviceId, metrics],
      );
      // A change is a sample whose value differs from the one before it (window function LAG).
      const ch = await c.query<{ time: Date; metric: string; value_bool: boolean }>(
        `SELECT time, metric, value_bool FROM (
           SELECT time, metric, value_bool, lag(value_bool) OVER (PARTITION BY metric ORDER BY time) AS prev
             FROM iotp.telemetry
            WHERE device_id = $1 AND metric = ANY($2) AND value_bool IS NOT NULL AND time > now() - interval '1 day'
         ) s WHERE prev IS NOT NULL AND prev <> value_bool
         ORDER BY time DESC LIMIT 20`,
        [deviceId, metrics],
      );
      const changes = ch.rows.map((x) => ({ t: x.time.toISOString(), metric: x.metric, value: x.value_bool }));
      return {
        current: cur.rows.map((x) => ({
          metric: x.metric,
          value: x.value_bool,
          at: x.time.toISOString(),
          since: changes.find((c) => c.metric === x.metric)?.t ?? null,
        })),
        changes,
      };
    });
  }
}
