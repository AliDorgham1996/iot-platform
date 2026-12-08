// Database access as iotp_command (NOBYPASSRLS). Every statement except the expiry sweep runs
// in a transaction that sets app.current_org, so RLS keeps each call inside one org (ADR-0005).
// [impl REQ-CMD-005] [impl REQ-DB-006] [impl REQ-DB-007]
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

export interface DeviceView {
  desiredOn: boolean | null;
  version: number;
  reportedOn: boolean | null;
  reportedAt: string | null;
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
  /** Set for user commands: the new desired value. Reconcile commands do not change it. */
  desiredOn?: boolean;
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

  deviceExists(orgId: string, deviceId: string): Promise<boolean> {
    return this.inOrg(orgId, async (c) => {
      const r = await c.query('SELECT 1 FROM iotp.devices WHERE org_id = $1 AND device_id = $2', [orgId, deviceId]);
      return r.rowCount === 1;
    });
  }

  /** Stores the command (and the new desired value) in one transaction. */
  create(cmd: NewCommand): Promise<void> {
    return this.inOrg(cmd.orgId, async (c) => {
      if (cmd.desiredOn !== undefined) {
        await c.query(
          `INSERT INTO iotp.device_state (org_id, device_id, desired_on) VALUES ($1, $2, $3)
           ON CONFLICT (org_id, device_id)
           DO UPDATE SET desired_on = EXCLUDED.desired_on, version = iotp.device_state.version + 1, updated_at = now()`,
          [cmd.orgId, cmd.deviceId, cmd.desiredOn],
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

  /** Desired value of a device, or null if nobody has asked for one yet. */
  desired(orgId: string, deviceId: string): Promise<boolean | null> {
    return this.inOrg(orgId, async (c) => {
      const d = await c.query<{ desired_on: boolean }>('SELECT desired_on FROM iotp.device_state WHERE device_id = $1', [deviceId]);
      return d.rows[0]?.desired_on ?? null;
    });
  }

  /** Desired vs reported state and the last 10 commands, for the dashboard. */
  view(orgId: string, deviceId: string): Promise<DeviceView> {
    return this.inOrg(orgId, async (c) => {
      const d = await c.query<{ desired_on: boolean; version: string }>('SELECT desired_on, version FROM iotp.device_state WHERE device_id = $1', [deviceId]);
      const rep = await c.query<{ value_bool: boolean; time: Date }>(
        `SELECT value_bool, time FROM iotp.telemetry
          WHERE device_id = $1 AND metric = 'relay_on' AND time > now() - interval '1 day'
          ORDER BY time DESC LIMIT 1`,
        [deviceId],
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
        desiredOn: d.rows[0]?.desired_on ?? null,
        version: Number(d.rows[0]?.version ?? 0),
        reportedOn: rep.rows[0]?.value_bool ?? null,
        reportedAt: rep.rows[0] ? iso(rep.rows[0].time) : null,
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
