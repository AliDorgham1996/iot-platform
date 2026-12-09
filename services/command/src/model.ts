// Pure command rules (no I/O), so they are unit-tested on their own.
// [impl REQ-CMD-001] [impl REQ-CMD-002] [impl REQ-CMD-003] [impl REQ-CMD-006] [impl REQ-CMD-010]
import { timingSafeEqual } from 'node:crypto';
import { createValidators, type AckV1, type CommandV1 } from '@iotp/contracts';
import type { ApiClient } from './config.js';

const validators = createValidators();

/** Channel name of the relay output in the demo device type (kept for the /relay route). */
export const RELAY_CHANNEL = 'relay_on';
export type CommandState = 'QUEUED' | 'IN_PROGRESS' | 'SUCCEEDED' | 'FAILED' | 'TIMED_OUT' | 'REJECTED';
export const OPEN_STATES: readonly CommandState[] = ['QUEUED', 'IN_PROGRESS'];

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

/** Body of POST .../relay: exactly {"on": true|false}. No toggle, ever (ADR-0004). */
export function parseRelayRequest(body: unknown): boolean {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HttpError(400, 'body must be {"on": true|false}');
  const keys = Object.keys(body);
  const on = (body as Record<string, unknown>).on;
  if (keys.length !== 1 || typeof on !== 'boolean') throw new HttpError(400, 'body must be {"on": true|false}');
  return on;
}

/** Body of POST .../outputs/{channel}: exactly {"value": <absolute value>}. */
export function parseOutputRequest(body: unknown): unknown {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new HttpError(400, 'body must be {"value": ...}');
  if (Object.keys(body).length !== 1 || !('value' in body)) throw new HttpError(400, 'body must be {"value": ...}');
  return (body as { value: unknown }).value;
}

/** The contract v1 command for an absolute output value, checked against the schema. */
export function buildCommand(id: string, name: string, params: Record<string, number | boolean>, now: Date): CommandV1 {
  const cmd: CommandV1 = { v: 1, id, name, params, ts: now.toISOString() };
  if (!validators.command(cmd)) throw new Error(`command breaks contract v1: ${JSON.stringify(validators.command.errors)}`);
  return cmd;
}

export type AckResult = { ok: true; ack: AckV1 } | { ok: false; reason: string };

export function decodeAck(payload: Buffer): AckResult {
  let msg: unknown;
  try {
    msg = JSON.parse(payload.toString('utf8'));
  } catch {
    return { ok: false, reason: 'bad_json' };
  }
  if (!validators.ack(msg)) return { ok: false, reason: 'schema' };
  return { ok: true, ack: msg };
}

/**
 * New state for a command after an ack, or null to ignore the ack. Final states never change,
 * so a late or repeated ack cannot undo TIMED_OUT or REJECTED.
 */
export function nextState(current: CommandState, ack: AckV1['state']): CommandState | null {
  if (!OPEN_STATES.includes(current)) return null;
  if (ack === 'IN_PROGRESS' && current === 'IN_PROGRESS') return null;
  return ack;
}

/** Which API client a bearer token belongs to; constant-time compare. */
export function authenticate(header: string | undefined, clients: readonly ApiClient[]): ApiClient {
  const m = /^Bearer (\S+)$/.exec(header ?? '');
  if (!m?.[1]) throw new HttpError(401, 'missing bearer token');
  const given = Buffer.from(m[1]);
  for (const c of clients) {
    const want = Buffer.from(c.token);
    if (want.length === given.length && timingSafeEqual(want, given)) return c;
  }
  throw new HttpError(401, 'unknown token');
}

/** A client may act only inside its own org (ADR-0005, ADR-0011). */
export function authorize(client: ApiClient, orgId: string): void {
  if (client.orgId !== orgId) throw new HttpError(403, 'forbidden: other org');
}
