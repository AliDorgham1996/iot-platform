import { createValidators } from '@iotp/contracts';
import { describe, expect, it } from 'vitest';
import { SimulatedDevice } from '../../src/device.js';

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
});
