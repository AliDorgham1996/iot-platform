import { describe, expect, it } from 'vitest';
import { decodeTelemetry } from '../../src/decode.js';

const T = 'org/demo-org/dev/th-001/telemetry';
const now = new Date('2026-12-08T10:00:05Z');
const buf = (v: unknown) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v));
const good = { v: 1, ts: '2026-12-08T10:00:00Z', seq: 3, boot: 2, fw: '0.1.0', metrics: { temperature: 24.5, humidity: 61, relay1: true, mode: 'auto' } };

describe('decodeTelemetry', () => {
  // [test REQ-INGEST-001]
  it('TST-INGEST-001 turns one message into one row per metric, typed by value', () => {
    const r = decodeTelemetry(T, buf(good), now, 300_000);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.orgId).toBe('demo-org');
    expect(r.rows).toHaveLength(4);
    expect(r.rows.find((x) => x.metric === 'temperature')).toMatchObject({ valueNum: 24.5, valueBool: null, valueText: null, seq: 3, boot: 2 });
    expect(r.rows.find((x) => x.metric === 'relay1')).toMatchObject({ valueNum: null, valueBool: true });
    expect(r.rows.find((x) => x.metric === 'mode')).toMatchObject({ valueText: 'auto' });
    expect(r.rows[0]!.time.toISOString()).toBe('2026-12-08T10:00:00.000Z');
  });

  // [test REQ-INGEST-001]
  it('TST-INGEST-002 uses the receive time when ts is missing', () => {
    const noTs: Partial<typeof good> = { ...good };
    delete noTs.ts;
    const r = decodeTelemetry(T, buf(noTs), now, 300_000);
    expect(r.ok && r.rows[0]!.time).toEqual(now);
  });

  // [test REQ-INGEST-002]
  it.each([
    ['bad_topic', 'org/demo-org/dev/th-001/status', buf(good)],
    ['bad_topic', 'org/Demo/dev/th-001/telemetry', buf(good)],
    ['too_large', T, buf({ ...good, metrics: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`m${i}`, 'x'.repeat(40)])) })],
    ['bad_json', T, buf('{not json')],
    ['schema', T, buf({ ...good, v: 2 })],
    ['schema', T, buf({ ...good, orgId: 'other-org' })],
    ['ts_in_future', T, buf({ ...good, ts: '2026-12-09T10:00:00Z' })],
  ])('TST-INGEST-003 rejects with reason %s', (reason, topic, payload) => {
    const r = decodeTelemetry(topic, payload, now, 300_000);
    expect(r).toMatchObject({ ok: false, reason });
  });
});
