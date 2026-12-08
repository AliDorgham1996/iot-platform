import { describe, expect, it } from 'vitest';
import { CachedRegistry } from '../../src/registry.js';

// [test REQ-INGEST-004]
describe('CachedRegistry', () => {
  it('TST-INGEST-008 caches answers and re-checks unknown devices sooner', async () => {
    let t = 0;
    let calls = 0;
    const known = new Set(['o1/d1']);
    const reg = new CachedRegistry(async (o, d) => (calls++, known.has(`${o}/${d}`)), 30_000, () => t);
    expect(await reg.exists('o1', 'd1')).toBe(true);
    expect(await reg.exists('o1', 'd1')).toBe(true);
    expect(calls).toBe(1);
    expect(await reg.exists('o1', 'd2')).toBe(false);
    known.add('o1/d2');
    t = 6000;
    expect(await reg.exists('o1', 'd2')).toBe(true);
    expect(await reg.exists('o2', 'd1')).toBe(false); // same device id, other org: unknown
  });
});
