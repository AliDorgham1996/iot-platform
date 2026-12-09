import { describe, expect, it } from 'vitest';
import type { CommandState } from '../../src/model.js';
import type { NewCommand, OutputValue } from '../../src/repository.js';
import { CommandService, type PublishOptions } from '../../src/service.js';

const ID = '3f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e0f';
const NOW = new Date('2026-12-08T10:00:00Z');

function setup(opts: { connected?: boolean; devices?: string[]; types?: Record<string, string> } = {}) {
  const devices = new Set(opts.devices ?? ['demo-org/th-001']);
  const types = opts.types ?? {};
  const created: NewCommand[] = [];
  const states = new Map<string, CommandState>();
  const reasons = new Map<string, string | null>();
  const desired = new Map<string, OutputValue>();
  const published: Array<{ topic: string; payload: string; options: PublishOptions }> = [];
  let n = 0;
  const repo = {
    deviceType: async (o: string, d: string) => (devices.has(`${o}/${d}`) ? (types[`${o}/${d}`] ?? 'sim-th-node') : null),
    create: async (c: NewCommand) => {
      created.push(c);
      states.set(c.id, 'QUEUED');
      if (c.desired) desired.set(c.desired.channel, c.desired.value);
    },
    commandState: async (_o: string, _d: string, id: string) => states.get(id) ?? null,
    setState: async (_o: string, _d: string, id: string, s: CommandState, r: string | null) => {
      states.set(id, s);
      reasons.set(id, r);
      return true;
    },
    desired: async () => [...desired].map(([channel, value]) => ({ channel, value })),
    view: async (_o: string, _d: string, channels: string[]) => ({
      outputs: channels.map((channel) => ({ channel, desired: desired.get(channel) ?? null, version: 1, reported: null, reportedAt: null })),
      commands: [],
    }),
    expire: async () => [{ orgId: 'demo-org', deviceId: 'th-001', id: ID }],
  };
  const publisher = {
    connected: opts.connected ?? true,
    publish: async (topic: string, payload: string, options: PublishOptions) => {
      published.push({ topic, payload, options });
    },
  };
  const ids = () => (n++ === 0 ? ID : `3f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e${String(n).padStart(2, '0')}`);
  const svc = new CommandService(repo, publisher, 30, () => undefined, undefined, () => NOW, ids);
  return { svc, created, states, reasons, published, desired };
}

const ack = (state: string, reason?: string) => Buffer.from(JSON.stringify({ v: 1, id: ID, state, ts: NOW.toISOString(), ...(reason ? { reason } : {}) }));
const status = (online: boolean) => Buffer.from(JSON.stringify({ v: 1, online }));

describe('CommandService', () => {
  // [test REQ-CMD-001] [test REQ-CMD-007]
  it('TST-CMD-007 stores desired state and the command, then publishes with expiry, response topic and correlation id', async () => {
    const t = setup();
    const r = await t.svc.setRelay('demo-org', 'th-001', true);
    expect(r).toEqual({ id: ID, state: 'QUEUED', channel: 'relay_on', value: true, expiresAt: '2026-12-08T10:00:30.000Z' });
    expect(t.created[0]).toMatchObject({ id: ID, source: 'user', desired: { channel: 'relay_on', value: true }, name: 'relay.set', params: { on: true } });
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
    expect(t.desired.get('relay_on')).toBe(false);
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

  // [test REQ-CMD-007] [test REQ-CMD-011]
  it('TST-CMD-011 when a device comes online it gets every desired output again (no desired change)', async () => {
    const t = setup();
    await t.svc.onStatus('demo-org', 'th-001', status(true));
    expect(t.published).toHaveLength(0); // nothing desired yet
    t.desired.set('relay_on', true);
    t.desired.set('setpoint', 7.5);
    await t.svc.onStatus('demo-org', 'th-001', status(false));
    expect(t.published).toHaveLength(0);
    await t.svc.onStatus('demo-org', 'th-001', status(true));
    expect(t.published.map((p) => JSON.parse(p.payload) as { name: string; params: unknown }).map((c) => [c.name, c.params])).toEqual([
      ['relay.set', { on: true }],
      ['setpoint.set', { value: 7.5 }],
    ]);
    expect(t.created.every((c) => c.source === 'reconcile' && c.desired === undefined)).toBe(true);
    // A command that is still open may never have reached a clean-session device: send again.
    await t.svc.onStatus('demo-org', 'th-001', status(true));
    expect(t.published).toHaveLength(4);
    expect((await t.svc.view('demo-org', 'th-001')).online).toBe(true);
  });

  // [test REQ-CMD-004]
  it('TST-CMD-012 the sweep reports expired commands', async () => {
    expect(await setup().svc.sweep()).toBe(1);
  });

  // [test REQ-CMD-010] [test REQ-CMD-011]
  it('TST-CMD-015 analogue outputs are checked against the declared range and step before anything is stored', async () => {
    const t = setup();
    const r = await t.svc.setOutput('demo-org', 'th-001', 'setpoint', 5.5);
    expect(r).toMatchObject({ state: 'QUEUED', channel: 'setpoint', value: 5.5 });
    expect(JSON.parse(t.published[0]!.payload)).toMatchObject({ name: 'setpoint.set', params: { value: 5.5 } });
    expect(t.desired.get('setpoint')).toBe(5.5);
    await expect(t.svc.setOutput('demo-org', 'th-001', 'setpoint', 10.5)).rejects.toMatchObject({ status: 400, code: 'out_of_range' });
    await expect(t.svc.setOutput('demo-org', 'th-001', 'setpoint', 5.55)).rejects.toMatchObject({ status: 400, code: 'off_step' });
    await expect(t.svc.setOutput('demo-org', 'th-001', 'setpoint', true)).rejects.toMatchObject({ status: 400, code: 'bad_type' });
    await expect(t.svc.setOutput('demo-org', 'th-001', 'temperature', 20)).rejects.toMatchObject({ status: 404 }); // an input, not an output
    expect(t.created).toHaveLength(1);
    const v = await t.svc.view('demo-org', 'th-001');
    expect(v.declared.map((c) => c.name)).toEqual(['relay_on', 'setpoint']);
    expect(v.outputs.find((o) => o.channel === 'setpoint')?.desired).toBe(5.5);
  });

  // [test REQ-CMD-012]
  it('TST-CMD-017 each device uses its own device type: the ESP32 gets led.set and brightness.set, never relay.set', async () => {
    const t = setup({ devices: ['demo-org/th-001', 'demo-org/esp-001', 'demo-org/odd-001'], types: { 'demo-org/esp-001': 'esp32-demo-node', 'demo-org/odd-001': 'no-such-type' } });
    await t.svc.setOutput('demo-org', 'esp-001', 'led_on', true);
    await t.svc.setOutput('demo-org', 'esp-001', 'led_brightness', 40);
    expect(t.published.map((p) => JSON.parse(p.payload) as { name: string; params: unknown })).toMatchObject([
      { name: 'led.set', params: { on: true } },
      { name: 'brightness.set', params: { value: 40 } },
    ]);
    await expect(t.svc.setOutput('demo-org', 'esp-001', 'relay_on', true)).rejects.toMatchObject({ status: 404, code: 'unknown output channel' });
    await expect(t.svc.setOutput('demo-org', 'esp-001', 'led_brightness', 101)).rejects.toMatchObject({ status: 400, code: 'out_of_range' });
    await expect(t.svc.setOutput('demo-org', 'odd-001', 'led_on', true)).rejects.toMatchObject({ status: 409, code: 'unknown device type' });
    const v = await t.svc.view('demo-org', 'esp-001');
    expect(v.deviceType).toEqual({ name: 'esp32-demo-node', title: 'ESP32 demo node' });
    expect(v.channels.map((c) => c.name)).toEqual(['temperature', 'humidity', 'motion', 'led_on', 'led_brightness']);
    expect(v.declared.map((c) => c.name)).toEqual(['led_on', 'led_brightness']);
    expect((await t.svc.view('demo-org', 'th-001')).declared.map((c) => c.name)).toEqual(['relay_on', 'setpoint']);
    // Catch-up for the ESP32 skips desired values of channels its type does not have.
    t.desired.set('relay_on', true);
    const before = t.published.length;
    await t.svc.onStatus('demo-org', 'esp-001', status(true));
    expect(t.published.slice(before).map((p) => (JSON.parse(p.payload) as { name: string }).name).sort()).toEqual(['brightness.set', 'led.set']);
    expect(t.created).toHaveLength(4);
  });
});
