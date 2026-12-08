import { describe, expect, it } from 'vitest';
import { HUMIDITY_RANGE, SensorModel, TEMPERATURE_RANGE } from '../../src/sensor-model.js';

// [test REQ-SIM-002]
describe('SensorModel', () => {
  it('TST-SIM-005 stays inside plausible ranges over a long run', () => {
    const model = new SensorModel(123);
    for (let i = 0; i < 20_000; i++) {
      const r = model.next();
      expect(r.temperature).toBeGreaterThanOrEqual(TEMPERATURE_RANGE.min);
      expect(r.temperature).toBeLessThanOrEqual(TEMPERATURE_RANGE.max);
      expect(r.humidity).toBeGreaterThanOrEqual(HUMIDITY_RANGE.min);
      expect(r.humidity).toBeLessThanOrEqual(HUMIDITY_RANGE.max);
    }
  });

  it('TST-SIM-006 is deterministic for a seed and moves in small steps', () => {
    const a = new SensorModel(9);
    const b = new SensorModel(9);
    let prev = a.next();
    b.next();
    for (let i = 0; i < 1000; i++) {
      const r = a.next();
      expect(b.next()).toEqual(r);
      expect(Math.abs(r.temperature - prev.temperature)).toBeLessThan(1);
      expect(Math.abs(r.humidity - prev.humidity)).toBeLessThan(2);
      prev = r;
    }
  });
});
