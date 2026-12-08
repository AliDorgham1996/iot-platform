import { describe, expect, it } from 'vitest';
import { deviceTopic, parseTopic } from '../../include/index.js';

// [test REQ-CONTRACTS-005]
describe('topics', () => {
  it('TST-CONTRACTS-004 builds and parses every v1 topic kind', () => {
    for (const kind of ['telemetry', 'status', 'cmd', 'cmd/ack'] as const) {
      const topic = deviceTopic('demo-org', 'th-001', kind);
      expect(topic).toBe(`org/demo-org/dev/th-001/${kind}`);
      expect(parseTopic(topic)).toEqual({ orgId: 'demo-org', deviceId: 'th-001', kind });
    }
  });

  it('TST-CONTRACTS-005 rejects bad slugs and unknown topics', () => {
    expect(() => deviceTopic('Demo Org', 'th-001', 'telemetry')).toThrow();
    expect(() => deviceTopic('demo-org', '+', 'telemetry')).toThrow();
    expect(parseTopic('org/demo-org/dev/th-001/secrets')).toBeNull();
    expect(parseTopic('org/#')).toBeNull();
    expect(parseTopic('tenant/demo-org/dev/th-001/telemetry')).toBeNull();
  });
});
