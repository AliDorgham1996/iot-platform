// Ingest entry point: shared MQTT subscription → decode → registry check → batch insert.
// Invalid messages go to the dead-letter topic with a reason (CLAUDE.md §6.1).
// [impl REQ-INGEST-001] [impl REQ-INGEST-006]
import mqtt from 'mqtt';
import pg from 'pg';
import { Batcher } from './batcher.js';
import { loadConfig } from './config.js';
import { decodeTelemetry, type RejectReason } from './decode.js';
import { log } from './log.js';
import { CachedRegistry } from './registry.js';
import { TelemetryRepository } from './repository.js';

export const TELEMETRY_SUBSCRIPTION = '$share/ingest/org/+/dev/+/telemetry';
export const DEAD_LETTER_TOPIC = 'sys/dead-letter/ingest';

const config = loadConfig(process.env);
const pool = new pg.Pool({ ...config.db, max: 4, application_name: 'iotp-ingest' });
pool.on('error', (err) => log('error', 'db pool error', { error: err.message }));
const repo = new TelemetryRepository(pool);
const registry = new CachedRegistry((o, d) => repo.deviceExists(o, d));

const stats = { received: 0, written: 0, rejected: {} as Partial<Record<RejectReason, number>> };
const batcher = new Batcher(
  async (rows) => {
    stats.written += await repo.insert(rows);
  },
  config.batchSize,
  config.flushMs,
  config.maxBuffered,
  (err) => log('error', 'insert failed, will retry', { error: (err as Error).message }),
);

const client = mqtt.connect(config.mqttUrl, {
  protocolVersion: 5,
  clientId: `svc-ingest-${process.pid}`,
  username: config.mqttUsername,
  password: config.mqttPassword,
  clean: true,
  reconnectPeriod: 2000,
});

function reject(topic: string, reason: RejectReason, detail?: string): void {
  stats.rejected[reason] = (stats.rejected[reason] ?? 0) + 1;
  log('warn', 'message rejected', { topic, reason, detail });
  client.publish(DEAD_LETTER_TOPIC, JSON.stringify({ topic, reason, detail, at: new Date().toISOString() }), { qos: 0 });
}

client.on('connect', () => {
  log('info', 'connected', { url: config.mqttUrl });
  client.subscribe(TELEMETRY_SUBSCRIPTION, { qos: 1 }, (err) => {
    if (err) log('error', 'subscribe failed', { error: err.message });
    else log('info', 'subscribed', { topic: TELEMETRY_SUBSCRIPTION });
  });
});
client.on('error', (err) => log('error', 'mqtt error', { error: err.message }));

client.on('message', (topic, payload) => {
  stats.received += 1;
  const result = decodeTelemetry(topic, payload, new Date(), config.maxClockSkewMs);
  if (!result.ok) return reject(topic, result.reason, result.detail);
  registry
    .exists(result.orgId, result.deviceId)
    .then((known) => (known ? batcher.add(result.rows) : reject(topic, 'unknown_device')))
    .catch((err: Error) => log('error', 'registry lookup failed', { topic, error: err.message }));
});

const statsTimer = setInterval(() => log('info', 'stats', { ...stats, buffered: batcher.size, dropped: batcher.dropped }), 60_000);

async function shutdown(signal: string): Promise<void> {
  log('info', 'shutting down', { signal });
  clearInterval(statsTimer);
  await new Promise<void>((r) => client.end(false, () => r()));
  await batcher.flush();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
