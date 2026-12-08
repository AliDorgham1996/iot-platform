// TypeScript shapes of the v1 payloads. Keep in step with include/v1/*.schema.json;
// the unit tests check fixtures against both.

export type MetricValue = number | boolean | string;

export interface TelemetryV1 {
  v: 1;
  ts?: string;
  seq: number;
  boot: number;
  fw: string;
  metrics: Record<string, MetricValue>;
}

export interface CommandV1 {
  v: 1;
  id: string;
  name: string;
  params: Record<string, MetricValue>;
  ts: string;
}

export type AckState = 'IN_PROGRESS' | 'SUCCEEDED' | 'FAILED' | 'REJECTED';

export interface AckV1 {
  v: 1;
  id: string;
  state: AckState;
  ts: string;
  reason?: string;
}

export interface StatusV1 {
  v: 1;
  online: boolean;
  ts?: string;
}
