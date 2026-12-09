import { describe, expect, it } from 'vitest';
import { authenticate, authorize, buildCommand, decodeAck, HttpError, nextState, parseOutputRequest, parseRelayRequest } from '../../src/model.js';

const ID = '3f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e0f';
const clients = [{ name: 'dashboard', token: 'a'.repeat(32), orgId: 'demo-org' }];

describe('command rules', () => {
  // [test REQ-CMD-002]
  it('TST-CMD-001 accepts only an explicit {"on": boolean}; no toggle', () => {
    expect(parseRelayRequest({ on: true })).toBe(true);
    expect(parseRelayRequest({ on: false })).toBe(false);
    for (const bad of [{}, { on: 'true' }, { on: 1 }, { toggle: true }, { on: true, extra: 1 }, [], null, 'on']) {
      expect(() => parseRelayRequest(bad)).toThrow(HttpError);
    }
  });

  // [test REQ-CMD-001] [test REQ-CMD-002]
  it('TST-CMD-002 builds a contract v1 command with id and server time', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    expect(buildCommand(ID, 'relay.set', { on: true }, now)).toEqual({ v: 1, id: ID, name: 'relay.set', params: { on: true }, ts: '2026-12-08T10:00:00.000Z' });
    expect(buildCommand(ID, 'setpoint.set', { value: 5.5 }, now).params).toEqual({ value: 5.5 });
    expect(() => buildCommand('not-a-uuid', 'relay.set', { on: true }, now)).toThrow(/contract v1/);
  });

  // [test REQ-CMD-010]
  it('TST-CMD-014 an output request body is exactly {"value": ...}', () => {
    expect(parseOutputRequest({ value: 5 })).toBe(5);
    expect(parseOutputRequest({ value: true })).toBe(true);
    for (const bad of [{}, { value: 1, x: 2 }, { v: 1 }, [], null]) expect(() => parseOutputRequest(bad)).toThrow(HttpError);
  });

  // [test REQ-CMD-003]
  it('TST-CMD-003 decodes acks against the schema', () => {
    const ok = decodeAck(Buffer.from(JSON.stringify({ v: 1, id: ID, state: 'SUCCEEDED', ts: '2026-12-08T10:00:01Z' })));
    expect(ok).toMatchObject({ ok: true, ack: { state: 'SUCCEEDED' } });
    expect(decodeAck(Buffer.from('{'))).toEqual({ ok: false, reason: 'bad_json' });
    expect(decodeAck(Buffer.from(JSON.stringify({ v: 1, id: ID, state: 'REJECTED', ts: '2026-12-08T10:00:01Z' })))).toEqual({ ok: false, reason: 'schema' });
  });

  // [test REQ-CMD-003] [test REQ-CMD-004]
  it('TST-CMD-004 final states never change; a late ack cannot undo TIMED_OUT', () => {
    expect(nextState('QUEUED', 'IN_PROGRESS')).toBe('IN_PROGRESS');
    expect(nextState('QUEUED', 'SUCCEEDED')).toBe('SUCCEEDED');
    expect(nextState('IN_PROGRESS', 'REJECTED')).toBe('REJECTED');
    expect(nextState('IN_PROGRESS', 'IN_PROGRESS')).toBeNull();
    for (const final of ['SUCCEEDED', 'FAILED', 'TIMED_OUT', 'REJECTED'] as const) expect(nextState(final, 'SUCCEEDED')).toBeNull();
  });

  // [test REQ-CMD-006]
  it('TST-CMD-005 a token is bound to one org; other orgs are forbidden', () => {
    expect(authenticate(`Bearer ${'a'.repeat(32)}`, clients).orgId).toBe('demo-org');
    expect(() => authenticate(undefined, clients)).toThrow(/missing/);
    expect(() => authenticate(`Bearer ${'b'.repeat(32)}`, clients)).toThrow(/unknown/);
    expect(() => authenticate(`Bearer ${'a'.repeat(31)}`, clients)).toThrow(/unknown/);
    expect(() => authorize(clients[0]!, 'demo-org')).not.toThrow();
    expect(() => authorize(clients[0]!, 'other-org')).toThrow(expect.objectContaining({ status: 403 }) as Error);
  });
});
