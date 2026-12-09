import { createValidators } from '@iotp/contracts';
import { describe, expect, it } from 'vitest';
import { SimulatedDevice } from '../../src/device.js';
import { DigitalInputModel } from '../../src/sensor-model.js';

const validators = createValidators();
const fixedNow = () => new Date('2026-12-08T10:00:00.000Z');

describe('SimulatedDevice', () => {
  // [test REQ-SIM-001] [test REQ-SIM-003]
  it('TST-SIM-001 every telemetry message passes contract v1', () => {
    const device = new SimulatedDevice(3, '0.1.0', 42, fixedNow);
    for (let i = 0; i < 500; i++) {
      const msg = device.nextTelemetry();
      expect(validators.telemetry(msg), JSON.stringify(validators.telemetry.errors)).toBe(true);
    }
  });

  // [test REQ-SIM-003]
  it('TST-SIM-002 seq starts at 0 per boot and increments by one; boot and fw are carried', () => {
    const device = new SimulatedDevice(7, '1.2.3', 1, fixedNow);
    const seqs = [device.nextTelemetry(), device.nextTelemetry(), device.nextTelemetry()].map((m) => m.seq);
    expect(seqs).toEqual([0, 1, 2]);
    const msg = device.nextTelemetry();
    expect(msg.boot).toBe(7);
    expect(msg.fw).toBe('1.2.3');
    expect(msg.ts).toBe('2026-12-08T10:00:00.000Z');
  });

  // [test REQ-SIM-004]
  it('TST-SIM-003 status messages pass contract v1', () => {
    const device = new SimulatedDevice(1, '0.1.0', 1, fixedNow);
    expect(validators.status(device.status(true))).toBe(true);
    expect(validators.status(device.status(false))).toBe(true);
  });

  it('TST-SIM-004 an invalid firmware version is caught before publishing', () => {
    const device = new SimulatedDevice(1, 'not-semver', 1, fixedNow);
    expect(() => device.nextTelemetry()).toThrow(/contract v1/);
  });

  // [test REQ-SIM-006]
  it('TST-SIM-009 relay.set switches the relay, acks SUCCEEDED and reports relay_on in telemetry', () => {
    const device = new SimulatedDevice(1, '0.1.0', 1, fixedNow);
    expect(device.nextTelemetry().metrics.relay_on).toBe(false);
    const out = device.handleCommand(cmd(ID1, 'relay.set', { on: true }));
    expect(out).toEqual({ ack: { v: 1, id: ID1, state: 'SUCCEEDED', ts: '2026-12-08T10:00:00.000Z' }, changed: true });
    expect(validators.ack(out.ack)).toBe(true);
    expect(device.nextTelemetry().metrics.relay_on).toBe(true);
    // Same value again: still SUCCEEDED (absolute value), nothing changes.
    expect(device.handleCommand(cmd(ID2, 'relay.set', { on: true }))).toMatchObject({ ack: { state: 'SUCCEEDED' }, changed: false });
  });

  // [test REQ-SIM-007]
  it('TST-SIM-010 a redelivered command id is not run twice and gets the same ack', () => {
    const device = new SimulatedDevice(1, '0.1.0', 1, fixedNow);
    const first = device.handleCommand(cmd(ID1, 'relay.set', { on: true }));
    device.handleCommand(cmd(ID2, 'relay.set', { on: false }));
    const again = device.handleCommand(cmd(ID1, 'relay.set', { on: true }));
    expect(again).toEqual({ ack: first.ack, changed: false });
    expect(device.relay).toBe(false);
  });

  // [test REQ-SIM-007]
  it('TST-SIM-011 unknown commands, toggles, bad params and stale commands are REJECTED with a reason', () => {
    const device = new SimulatedDevice(1, '0.1.0', 1, fixedNow);
    expect(device.handleCommand(cmd(ID1, 'relay.toggle', {})).ack).toMatchObject({ state: 'REJECTED', reason: 'unknown_command' });
    expect(device.handleCommand(cmd(ID2, 'relay.set', { on: 'yes' })).ack).toMatchObject({ state: 'REJECTED', reason: 'bad_params' });
    expect(device.handleCommand(cmd(ID3, 'relay.set', { on: true }, '2026-12-08T09:58:00.000Z')).ack).toMatchObject({ state: 'REJECTED', reason: 'expired' });
    expect(device.handleCommand(Buffer.from(JSON.stringify({ v: 1, id: ID4, name: 'relay.set' }))).ack).toMatchObject({ state: 'REJECTED', reason: 'invalid_command' });
    expect(device.handleCommand(Buffer.from('not json')).ack).toBeNull();
    expect(device.relay).toBe(false);
  });

  // [test REQ-SIM-008]
  it('TST-SIM-014 telemetry carries the door_open digital input and a change is reported by checkInputs', () => {
    const door = new DigitalInputModel(3, 2, 1000); // flips about every second check
    const device = new SimulatedDevice(1, '0.1.0', 1, fixedNow, door);
    expect(device.nextTelemetry().metrics.door_open).toBe(false);
    let changed = false;
    for (let i = 0; i < 20 && !changed; i++) changed = device.checkInputs();
    expect(changed).toBe(true);
    const msg = device.nextTelemetry();
    expect(msg.metrics.door_open).toBe(true);
    expect(validators.telemetry(msg)).toBe(true);
  });

  // [test REQ-SIM-009]
  it('TST-SIM-015 setpoint.set sets the 0-10 V analogue output inside its range and reports it', () => {
    const device = new SimulatedDevice(1, '0.1.0', 1, fixedNow);
    expect(device.nextTelemetry().metrics.setpoint).toBe(0);
    expect(device.handleCommand(cmd(ID1, 'setpoint.set', { value: 7.5 }))).toMatchObject({ ack: { state: 'SUCCEEDED' }, changed: true });
    expect(device.nextTelemetry().metrics.setpoint).toBe(7.5);
    expect(device.handleCommand(cmd(ID2, 'setpoint.set', { value: 12 })).ack).toMatchObject({ state: 'REJECTED', reason: 'out_of_range' });
    expect(device.handleCommand(cmd(ID3, 'setpoint.set', { value: 2.25 })).ack).toMatchObject({ state: 'REJECTED', reason: 'off_step' });
    expect(device.handleCommand(cmd(ID4, 'setpoint.set', { on: true })).ack).toMatchObject({ state: 'REJECTED', reason: 'bad_params' });
    expect(device.output('setpoint')).toBe(7.5);
  });
});

const ID1 = '00000000-0000-4000-8000-000000000001';
const ID2 = '00000000-0000-4000-8000-000000000002';
const ID3 = '00000000-0000-4000-8000-000000000003';
const ID4 = '00000000-0000-4000-8000-000000000004';
function cmd(id: string, name: string, params: Record<string, unknown>, ts = '2026-12-08T09:59:59.000Z'): Buffer {
  return Buffer.from(JSON.stringify({ v: 1, id, name, params, ts }));
}
