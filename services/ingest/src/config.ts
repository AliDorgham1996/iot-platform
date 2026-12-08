// Ingest configuration from IOTP_INGEST_* environment variables only.
// [impl REQ-INGEST-007]
export interface IngestConfig {
  mqttUrl: string;
  mqttUsername: string;
  mqttPassword: string;
  db: { host: string; port: number; database: string; user: string; password: string };
  batchSize: number;
  flushMs: number;
  maxBuffered: number;
  maxClockSkewMs: number;
}

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const v = env[name];
  if (v === undefined || v === '') throw new Error(`Missing environment variable ${name}`);
  return v;
}

function int(env: Env, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const v = Number(raw);
  if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${name} must be an integer between ${min} and ${max}, got "${raw}"`);
  return v;
}

export function loadConfig(env: Env): IngestConfig {
  return {
    mqttUrl: env.IOTP_INGEST_MQTT_URL ?? 'mqtt://localhost:1883',
    mqttUsername: env.IOTP_INGEST_MQTT_USERNAME ?? 'svc-ingest',
    mqttPassword: required(env, 'IOTP_INGEST_MQTT_PASSWORD'),
    db: {
      host: env.IOTP_INGEST_DB_HOST ?? 'localhost',
      port: int(env, 'IOTP_INGEST_DB_PORT', 5432, 1, 65535),
      database: env.IOTP_INGEST_DB_NAME ?? 'iotp',
      user: env.IOTP_INGEST_DB_USER ?? 'iotp_ingest',
      password: required(env, 'IOTP_INGEST_DB_PASSWORD'),
    },
    batchSize: int(env, 'IOTP_INGEST_BATCH_SIZE', 200, 1, 5000),
    flushMs: int(env, 'IOTP_INGEST_FLUSH_MS', 200, 10, 10_000),
    maxBuffered: int(env, 'IOTP_INGEST_MAX_BUFFERED', 20_000, 100, 1_000_000),
    maxClockSkewMs: int(env, 'IOTP_INGEST_MAX_CLOCK_SKEW_MS', 300_000, 1000, 86_400_000),
  };
}
