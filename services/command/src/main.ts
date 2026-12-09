// Command service entry point: HTTP API + MQTT (commands out; acks and status in) + expiry sweep.
// [impl REQ-CMD-001] [impl REQ-CMD-007] [impl REQ-CMD-008]
import { parseTopic } from '@iotp/contracts';
import mqtt from 'mqtt';
import pg from 'pg';
import { getDeviceType } from '@iotp/device-types';
import { loadConfig } from './config.js';
import { log } from './log.js';
import { CommandRepository } from './repository.js';
import { createCommandServer } from './server.js';
import { CommandService, type Publisher } from './service.js';

// Single instance in the demo, so plain subscriptions: retained status messages are delivered
// on connect (MQTT 5 does not send retained messages to shared subscriptions).
export const SUBSCRIPTIONS = ['org/+/dev/+/cmd/ack', 'org/+/dev/+/status'];

const config = loadConfig(process.env);
const pool = new pg.Pool({ ...config.db, max: 4, application_name: 'iotp-command' });
pool.on('error', (err) => log('error', 'db pool error', { error: err.message }));

const client = mqtt.connect(config.mqttUrl, {
  protocolVersion: 5,
  clientId: `svc-command-${process.pid}`,
  username: config.mqttUsername,
  password: config.mqttPassword,
  clean: true,
  reconnectPeriod: 2000,
});

const publisher: Publisher = {
  get connected() {
    return client.connected;
  },
  async publish(topic, payload, o) {
    await client.publishAsync(topic, payload, {
      qos: 1,
      retain: false,
      properties: { messageExpiryInterval: o.expirySeconds, responseTopic: o.responseTopic, correlationData: o.correlationData },
    });
  },
};

// Demo: every device is of the default type until the registry stores a type per device (ADR-0012).
const service = new CommandService(new CommandRepository(pool), publisher, config.ttlSeconds, log, getDeviceType());

client.on('connect', () => {
  log('info', 'connected', { url: config.mqttUrl });
  client.subscribe(SUBSCRIPTIONS, { qos: 1 }, (err, granted) => {
    if (err) return log('error', 'subscribe failed', { error: err.message });
    const refused = (granted ?? []).filter((g) => g.qos > 2);
    if (refused.length) log('error', 'subscription refused by broker ACL', { topics: refused.map((g) => g.topic) });
    else log('info', 'subscribed', { topics: SUBSCRIPTIONS });
  });
});
client.on('error', (err) => log('error', 'mqtt error', { error: err.message }));
client.on('message', (topic, payload) => {
  const t = parseTopic(topic);
  if (!t) return;
  const work = t.kind === 'cmd/ack' ? service.onAck(t.orgId, t.deviceId, payload) : t.kind === 'status' ? service.onStatus(t.orgId, t.deviceId, payload) : null;
  work?.catch((err: Error) => log('error', 'message handling failed', { topic, error: err.message }));
});

let sweeping = false;
const sweepTimer = setInterval(() => {
  if (sweeping) return;
  sweeping = true;
  service
    .sweep()
    .catch((err: Error) => log('error', 'expiry sweep failed', { error: err.message }))
    .finally(() => (sweeping = false));
}, config.sweepMs);

const server = createCommandServer(service, config.clients);
server.listen(config.port, '0.0.0.0', () => log('info', 'listening', { port: config.port, ttlSeconds: config.ttlSeconds }));

async function shutdown(signal: string): Promise<void> {
  log('info', 'shutting down', { signal });
  clearInterval(sweepTimer);
  server.close();
  await new Promise<void>((r) => client.end(false, () => r()));
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
