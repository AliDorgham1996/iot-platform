// Pure message handling: topic + payload → rows, or a rejection reason for the dead-letter topic.
// [impl REQ-INGEST-001] [impl REQ-INGEST-002] [impl REQ-INGEST-004]
import { createValidators, MAX_TELEMETRY_BYTES, parseTopic, type TelemetryV1 } from '@iotp/contracts';

const validators = createValidators();

export interface TelemetryRow {
  time: Date;
  orgId: string;
  deviceId: string;
  metric: string;
  valueNum: number | null;
  valueBool: boolean | null;
  valueText: string | null;
  seq: number;
  boot: number;
}

export type RejectReason = 'bad_topic' | 'too_large' | 'bad_json' | 'schema' | 'ts_in_future' | 'unknown_device';

export type DecodeResult =
  | { ok: true; orgId: string; deviceId: string; rows: TelemetryRow[] }
  | { ok: false; reason: RejectReason; detail?: string };

export function decodeTelemetry(topic: string, payload: Buffer, receivedAt: Date, maxClockSkewMs: number): DecodeResult {
  const parsed = parseTopic(topic);
  if (!parsed || parsed.kind !== 'telemetry') return { ok: false, reason: 'bad_topic' };
  if (payload.length > MAX_TELEMETRY_BYTES) return { ok: false, reason: 'too_large', detail: `${payload.length} bytes` };

  let data: unknown;
  try {
    data = JSON.parse(payload.toString('utf8'));
  } catch {
    return { ok: false, reason: 'bad_json' };
  }
  if (!validators.telemetry(data)) {
    return { ok: false, reason: 'schema', detail: JSON.stringify(validators.telemetry.errors?.slice(0, 3)) };
  }
  const msg: TelemetryV1 = data;
  // Buffered readings keep their own time; live ones without ts take the receive time (ADR-0004).
  const time = msg.ts ? new Date(msg.ts) : receivedAt;
  if (time.getTime() - receivedAt.getTime() > maxClockSkewMs) return { ok: false, reason: 'ts_in_future', detail: String(msg.ts) };

  const rows = Object.entries(msg.metrics).map(([metric, value]): TelemetryRow => ({
    time,
    orgId: parsed.orgId,
    deviceId: parsed.deviceId,
    metric,
    valueNum: typeof value === 'number' ? value : null,
    valueBool: typeof value === 'boolean' ? value : null,
    valueText: typeof value === 'string' ? value : null,
    seq: msg.seq,
    boot: msg.boot,
  }));
  return { ok: true, orgId: parsed.orgId, deviceId: parsed.deviceId, rows };
}
