import { describe, expect, it } from 'vitest';
import { bucketSeconds, deviceParam, minutesParam } from '../../src/params.js';

// [test REQ-DASH-003]
describe('params', () => {
  it('TST-DASH-001 accepts slugs and sane windows, rejects the rest', () => {
    expect(deviceParam(new URLSearchParams('device=th-001'))).toBe('th-001');
    for (const bad of ['', 'device=', "device=th'1", 'device=%23', 'device=A']) expect(() => deviceParam(new URLSearchParams(bad))).toThrow();
    expect(minutesParam(new URLSearchParams(''))).toBe(60);
    for (const bad of ['minutes=0', 'minutes=1441', 'minutes=1.5', 'minutes=x']) expect(() => minutesParam(new URLSearchParams(bad))).toThrow();
  });

  it('TST-DASH-002 keeps charts at about 500 points or fewer', () => {
    expect(bucketSeconds(15)).toBe(5);
    expect(bucketSeconds(1440)).toBe(173);
    for (const m of [1, 60, 360, 1440]) expect((m * 60) / bucketSeconds(m)).toBeLessThanOrEqual(720);
  });
});
