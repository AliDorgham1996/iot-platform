// MQTT topic builders and parser for contract v1 (ADR-0004).
// [impl REQ-CONTRACTS-005]

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

export type TopicKind = 'telemetry' | 'status' | 'cmd' | 'cmd/ack';

const KINDS: readonly TopicKind[] = ['telemetry', 'status', 'cmd', 'cmd/ack'];

export interface ParsedTopic {
  orgId: string;
  deviceId: string;
  kind: TopicKind;
}

function assertSlug(name: string, value: string): void {
  if (!SLUG_PATTERN.test(value)) {
    throw new Error(`${name} "${value}" is not a valid slug (${SLUG_PATTERN.source})`);
  }
}

export function deviceTopic(orgId: string, deviceId: string, kind: TopicKind): string {
  assertSlug('orgId', orgId);
  assertSlug('deviceId', deviceId);
  return `org/${orgId}/dev/${deviceId}/${kind}`;
}

/** Returns null for any topic that is not part of contract v1. */
export function parseTopic(topic: string): ParsedTopic | null {
  const parts = topic.split('/');
  if (parts.length < 5 || parts[0] !== 'org' || parts[2] !== 'dev') return null;
  const [, orgId = '', , deviceId = '', ...rest] = parts;
  const kind = rest.join('/') as TopicKind;
  if (!SLUG_PATTERN.test(orgId) || !SLUG_PATTERN.test(deviceId) || !KINDS.includes(kind)) return null;
  return { orgId, deviceId, kind };
}
