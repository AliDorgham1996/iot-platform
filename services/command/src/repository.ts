// Database access as iotp_command (NOBYPASSRLS). Every statement except the expiry sweep runs
// in a transaction that sets app.current_org, so RLS keeps each call inside one org (ADR-0005).
// [impl REQ-CMD-005] [impl REQ-CMD-011] [impl REQ-DB-006] [impl REQ-DB-007] [impl REQ-DB-008]
import pg from 'pg';
import type { CommandState } from './model.js';

export interface CommandRow {
  id: string;
  name: string;
  params: Record<string, unknown>;
  source: 'user' | 'reconcile';
  state: CommandState;
  reason: string | null;
  createdAt: string;
  expiresAt: string;
  updatedAt: string;
}

export type OutputValue = number | boolean;

export interface OutputState {
  channel: string;
  desired: OutputValue | null;
  version: number;
  reported: OutputValue | null;
  reportedAt: string | null;
}

export interface DeviceView {
  outputs: OutputState[];
  commands: CommandRow[];
}

export interface NewCommand {
  id: string;
  orgId: string;
  deviceId: string;
  name: string;
  params: Record<string, unknown>;
  source: 'user' | 'reconcile';
  createdAt: Date;
  expiresAt: Date;
  /** Set for user commands: the new desired value of one output. Reconcile commands do not change it. */
  desired?: { channel: string; value: OutputValue };
}

const iso = (d: Date) => d.toISOString();

export class CommandRepository {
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

  /** The device's type name (ADR-0012), or null if the device is not registered in this org. [impl REQ-CMD-012] */
  deviceType(orgId: string, deviceId: string): Promise<string | null> {
    return this.inOrg(orgId, async (c) => {
      const r = await c.query<{ device_type: string }>('SELECT device_type FROM iotp.devices WHERE org_id = $1 AND device_id = $2', [orgId, deviceId]);
      return r.rows[0]?.device_type ?? null;
    });
  }

  /** Stores the command (and the new desired value) in one transaction. */
  create(cmd: NewCommand): Promise<void> {
    return this.inOrg(cmd.orgId, async (c) => {
      if (cmd.desired !== undefined) {
        const { channel, value } = cmd.desired;
        await c.query(
          `INSERT INTO iotp.desired_outputs (org_id, device_id, channel, value_num, value_bool) VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (org_id, device_id, channel)
           DO UPDATE SET value_num = EXCLUDED.value_num, value_bool = EXCLUDED.value_bool,
                         version = iotp.desired_outputs.version + 1, updated_at = now()`,
          [cmd.orgId, cmd.deviceId, channel, typeof value === 'number' ? value : null, typeof value === 'boolean' ? value : null],
        );
      }
      await c.query(
        `INSERT INTO iotp.commands (id, org_id, device_id, name, params, source, created_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [cmd.id, cmd.orgId, cmd.deviceId, cmd.name, JSON.stringify(cmd.params), cmd.source, cmd.createdAt, cmd.expiresAt],
      );
    });
  }

  /** Current state of one command of this org/device, or null if there is none. */
  commandState(orgId: string, deviceId: string, id: string): Promise<CommandState | null> {
    return this.inOrg(orgId, async (c) => {
      const r = await c.query<{ state: CommandState }>('SELECT state FROM iotp.commands WHERE id = $1 AND device_id = $2', [id, deviceId]);
      return r.rows[0]?.state ?? null;
    });
  }

  /** Moves an open command to `state`. Returns false if it was already final (nothing changed). */
  setState(orgId: string, deviceId: string, id: string, state: CommandState, reason: string | null): Promise<boolean> {
    return this.inOrg(orgId, async (c) => {
      const r = await c.query(
        `UPDATE iotp.commands SET state = $3, reason = $4, updated_at = now()
          WHERE id = $1 AND device_id = $2 AND state IN ('QUEUED', 'IN_PROGRESS')`,
        [id, deviceId, state, reason],
      );
      return r.rowCount === 1;
    });
  }

  /** Desired values of a device's outputs (only those somebody has set). */
  desired(orgId: string, deviceId: string): Promise<Array<{ channel: string; value: OutputValue }>> {
    return this.inOrg(orgId, async (c) => {
      const r = await c.query<{ channel: string; value_num: number | null; value_bool: boolean | null }>(
        'SELECT channel, value_num, value_bool FROM iotp.desired_outputs WHERE device_id = $1 ORDER BY channel',
        [deviceId],
      );
      return r.rows.map((x) => ({ channel: x.channel, value: (x.value_bool ?? x.value_num) as OutputValue }));
    });
  }

  /** Desired vs reported value per output channel and the last 10 commands, for the dashboard. */
  view(orgId: string, deviceId: string, channels: string[]): Promise<DeviceView> {
    return this.inOrg(orgId, async (c) => {
      const d = await c.query<{ channel: string; value_num: number | null; value_bool: boolean | null; version: string }>(
        'SELECT channel, value_num, value_bool, version FROM iotp.desired_outputs WHERE device_id = $1',
        [deviceId],
      );
      // Reported = the device's own latest reading of the output's metric (same name as the channel).
      const rep = await c.query<{ metric: string; value_num: number | null; value_bool: boolean | null; time: Date }>(
        `SELECT DISTINCT ON (metric) metric, value_num, value_bool, time FROM iotp.telemetry
          WHERE device_id = $1 AND metric = ANY($2) AND time > now() - interval '1 day'
          ORDER BY metric, time DESC`,
        [deviceId, channels],
      );
      const cmds = await c.query<{
        id: string; name: string; params: Record<string, unknown>; source: 'user' | 'reconcile'; state: CommandState;
        reason: string | null; created_at: Date; expires_at: Date; updated_at: Date;
      }>(
        `SELECT id, name, params, source, state, reason, created_at, expires_at, updated_at
           FROM iotp.commands WHERE device_id = $1 ORDER BY created_at DESC LIMIT 10`,
        [deviceId],
      );
      return {
        outputs: channels.map((channel) => {
          const des = d.rows.find((x) => x.channel === channel);
          const r = rep.rows.find((x) => x.metric === channel);
          return {
            channel,
            desired: des ? ((des.value_bool ?? des.value_num) as OutputValue) : null,
            version: Number(des?.version ?? 0),
            reported: r ? ((r.value_bool ?? r.value_num) as OutputValue | null) : null,
            reportedAt: r ? iso(r.time) : null,
          };
        }),
        commands: cmds.rows.map((r) => ({
          id: r.id, name: r.name, params: r.params, source: r.source, state: r.state, reason: r.reason,
          createdAt: iso(r.created_at), expiresAt: iso(r.expires_at), updatedAt: iso(r.updated_at),
        })),
      };
    });
  }

  /** Marks overdue open commands TIMED_OUT in every org (narrow SECURITY DEFINER function). */
  async expire(): Promise<Array<{ orgId: string; deviceId: string; id: string }>> {
    const r = await this.pool.query<{ org_id: string; device_id: string; id: string }>('SELECT org_id, device_id, id FROM iotp.expire_commands()');
    return r.rows.map((x) => ({ orgId: x.org_id, deviceId: x.device_id, id: x.id }));
  }
}
