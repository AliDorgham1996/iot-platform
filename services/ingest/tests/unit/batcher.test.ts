import { describe, expect, it, vi } from 'vitest';
import { Batcher } from '../../src/batcher.js';
import type { TelemetryRow } from '../../src/decode.js';

const row = (i: number): TelemetryRow => ({
  time: new Date(i * 1000), orgId: 'o1', deviceId: 'd1', metric: 'm', valueNum: i, valueBool: null, valueText: null, seq: i, boot: 1,
});

describe('Batcher', () => {
  // [test REQ-INGEST-003]
  it('TST-INGEST-004 flushes when the batch is full', async () => {
    const flushed: number[] = [];
    const b = new Batcher(async (rows) => void flushed.push(rows.length), 3, 10_000, 100);
    b.add([row(1), row(2), row(3), row(4)]);
    await b.flush();
    expect(flushed).toEqual([3, 1]);
  });

  // [test REQ-INGEST-003]
  it('TST-INGEST-005 flushes after flushMs when the batch is not full', async () => {
    vi.useFakeTimers();
    const fn = vi.fn(async () => undefined);
    const b = new Batcher(fn, 100, 200, 1000);
    b.add([row(1)]);
    expect(fn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(250);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  // [test REQ-INGEST-005]
  it('TST-INGEST-006 is bounded and drops the oldest rows first', () => {
    const b = new Batcher(async () => undefined, 1000, 10_000, 5);
    b.add([1, 2, 3, 4, 5, 6, 7].map(row));
    expect(b.size).toBe(5);
    expect(b.dropped).toBe(2);
  });

  // [test REQ-INGEST-003]
  it('TST-INGEST-007 keeps rows and reports the error when an insert fails, then retries', async () => {
    vi.useFakeTimers();
    let fail = true;
    const written: number[] = [];
    const errors: unknown[] = [];
    const b = new Batcher(async (rows) => {
      if (fail) throw new Error('db down');
      written.push(rows.length);
    }, 10, 200, 100, (e) => errors.push(e));
    b.add([row(1), row(2)]);
    await b.flush();
    expect(errors).toHaveLength(1);
    expect(b.size).toBe(2);
    fail = false;
    await vi.advanceTimersByTimeAsync(1100);
    await b.flush();
    expect(written).toEqual([2]);
    expect(b.size).toBe(0);
    vi.useRealTimers();
  });
});
