import { describe, expect, it } from 'vitest';
import type { CommandState } from '../../src/model.js';
import type { NewCommand } from '../../src/repository.js';
import { CommandService, type PublishOptions } from '../../src/service.js';

const ID = '3f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e0f';
const NOW = new Date('2026-12-08T10:00:00Z');

function setup(opts: { connected?: boolean; failPublish?: boolean; devices?: string[] } = {}) {
  const devices = new Set(opts.devices ?? ['demo-org/th-001']);
  const created: NewCommand[] = [];
  const states = new Map<string, CommandState>();
  const reasons = new Map<string, string | null>();
  let desired: boolean | null = null;
  const published: Array<{ topic: string; payload: string; options: PublishOptions }> = [];
  const repo = {
    deviceExists: async (o: string, d: string) => devices.has(`${o}/${d}`),
    create: async (c: NewCommand) => {
      created.push(c);
      states.set(c.id, 'QUEUED');
      if (c.desiredOn !== undefined) desired = c.desiredOn;
    },
    commandState: async (_o: string, _d: string, id: string) => states.get(id) ?? null,
    setState: async (_o: string, _d: string, id: string, s: CommandState, r: string | null) => {
      states.set(id, s);
      reasons.set(id, r);
      return true;
    },
    desired: async () => desired,
    view: async () => ({ desiredOn: desired, version: 1, reportedOn: null, reportedAt: null, commands: [] }),
    expire: async () => [{ orgId: 'demo-org', deviceId: 'th-001', id: ID }],
  };
  const publisher = {
    connected: opts.connected ?? true,
    publish: async (topic: string, payload: string, options: PublishOptions) => {
      if (opts.failPublish) throw new Error('boom');
      published.push({ topic, payload, options });
    },
  };
  const svc = new CommandService(repo, publisher, 30, () => undefined, () => NOW, () => ID);
  return { svc, created, states, reasons, published, setDesired: (v: boolean) => (desired = v) };
}

const ack = (state: string, reason?: string) => Buffer.from(JSON.stringify({ v: 1, id: ID, state, ts: NOW.toISOString(), ...(reason ? { reason } : {}) }));

describe('CommandService', () => {
  // [test REQ-CMD-001] [test REQ-CMD-007]
  it('TST-CMD-007 stores desired state and the command, then publishes with expiry, response topic and correlation id', async () => {
    const t = setup();
    const r = await t.svc.setRelay('demo-org', 'th-001', true);
    expect(r).toEqual({ id: ID, state: 'QUEUED', desiredOn: true, expiresAt: '2026-12-08T10:00:30.000Z' });
    expect(t.created[0]).toMatchObject({ id: ID, source: 'user', desiredOn: true, name: 'relay.set', params: { on: true } });
    expect(t.published).toHaveLength(1);
    expect(t.published[0]!.topic).toBe('org/demo-org/dev/th-001/cmd');
    expect(JSON.parse(t.published[0]!.payload)).toMatchObject({ v: 1, id: ID, name: 'relay.set', params: { on: true } });
    expect(t.published[0]!.options).toEqual({ expirySeconds: 30, responseTopic: 'org/demo-org/dev/th-001/cmd/ack', correlationData: Buffer.from(ID) });
  });

  // [test REQ-CMD-006]
  it('TST-CMD-008 unknown or other-org devices get 404 and nothing is stored or sent', async () => {
    const t = setup();
    await expect(t.svc.setRelay('other-org', 'th-001', true)).rejects.toMatchObject({ status: 404 });
    expect(t.created).toHaveLength(0);
    expect(t.published).toHaveLength(0);
  });

  // [test REQ-CMD-007]
  it('TST-CMD-009 if the broker is down the command is FAILED but desired state is kept for catch-up', async () => {
    const t = setup({ connected: false });
    const r = await t.svc.setRelay('demo-org', 'th-001', false);
    expect(r.state).toBe('FAILED');
    expect(t.states.get(ID)).toBe('FAILED');
    expect(t.reasons.get(ID)).toBe('publish_failed');
    expect(t.created[0]!.desiredOn).toBe(false);
  });

  // [test REQ-CMD-003]
  it('TST-CMD-010 acks move the command through its states; REJECTED keeps the reason', async () => {
    const t = setup();
    await t.svc.setRelay('demo-org', 'th-001', true);
    await t.svc.onAck('demo-org', 'th-001', ack('SUCCEEDED'));
    expect(t.states.get(ID)).toBe('SUCCEEDED');
    t.states.set(ID, 'QUEUED');
    await t.svc.onAck('demo-org', 'th-001', ack('REJECTED', 'unknown_command'));
    expect(t.states.get(ID)).toBe('REJECTED');
    expect(t.reasons.get(ID)).toBe('unknown_command');
    await t.svc.onAck('demo-org', 'th-001', ack('SUCCEEDED'));
    expect(t.states.get(ID)).toBe('REJECTED');
  });

  // [test REQ-CMD-007]
  it('TST-CMD-011 when a device comes online it gets the desired value again (no desired change)', async () => {
    const t = setup();
    await t.svc.onStatus('demo-org', 'th-001', Buffer.from(JSON.stringify({ v: 1, online: true })));
    expect(t.published).toHaveLength(0); // nothing desired yet
    t.setDesired(true);
    await t.svc.onStatus('demo-org', 'th-001', Buffer.from(JSON.stringify({ v: 1, online: false })));
    expect(t.published).toHaveLength(0);
    await t.svc.onStatus('demo-org', 'th-001', Buffer.from(JSON.stringify({ v: 1, online: true })));
    expect(t.published).toHaveLength(1);
    expect(t.created[0]).toMatchObject({ source: 'reconcile', params: { on: true } });
    expect(t.created[0]!.desiredOn).toBeUndefined();
    // A command that is still open may never have reached a clean-session device: send again.
    await t.svc.onStatus('demo-org', 'th-001', Buffer.from(JSON.stringify({ v: 1, online: true })));
    expect(t.published).toHaveLength(2);
    expect((await t.svc.view('demo-org', 'th-001')).online).toBe(true);
  });

  // [test REQ-CMD-004]
  it('TST-CMD-012 the sweep reports expired commands', async () => {
    expect(await setup().svc.sweep()).toBe(1);
  });
});
