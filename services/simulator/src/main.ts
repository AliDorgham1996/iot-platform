// Simulator entry point: connect with MQTT 5, announce status (Last Will = offline), publish telemetry.
// [impl REQ-SIM-001] [impl REQ-SIM-004] [impl REQ-SIM-006] [impl REQ-SIM-008] [impl REQ-SIM-009]
import { deviceTopic } from '@iotp/contracts';
import mqtt from 'mqtt';
import { loadConfig } from './config.js';
import { SimulatedDevice } from './device.js';
import { DigitalInputModel } from './sensor-model.js';
import { log } from './log.js';

const config = loadConfig(process.env);
const device = new SimulatedDevice(config.boot, config.fw, config.seed, undefined, new DigitalInputModel(config.seed + 1, config.doorMeanSeconds, config.inputCheckMs));
const telemetryTopic = deviceTopic(config.orgId, config.deviceId, 'telemetry');
const statusTopic = deviceTopic(config.orgId, config.deviceId, 'status');
const commandTopic = deviceTopic(config.orgId, config.deviceId, 'cmd');
const ackTopic = deviceTopic(config.orgId, config.deviceId, 'cmd/ack');

const client = mqtt.connect(config.mqttUrl, {
  protocolVersion: 5,
  clientId: `${config.orgId}.${config.deviceId}`,
  username: config.username,
  password: config.password,
  clean: true,
  keepalive: 30,
  reconnectPeriod: 2000,
  will: { topic: statusTopic, payload: Buffer.from(JSON.stringify({ v: 1, online: false })), qos: 1, retain: true },
});

let timer: NodeJS.Timeout | undefined;
let inputTimer: NodeJS.Timeout | undefined;

function publishTelemetry(): void {
  if (!client.connected) return; // skip while offline; a real device would buffer (bounded) with ts set
  try {
    const message = device.nextTelemetry();
    client.publish(telemetryTopic, JSON.stringify(message), { qos: 1 }, (err) => {
      if (err) log('warn', 'publish failed', { topic: telemetryTopic, error: err.message });
    });
    log('info', 'telemetry', { topic: telemetryTopic, seq: message.seq, metrics: message.metrics });
  } catch (err) {
    log('error', 'payload rejected before publish', { error: (err as Error).message });
  }
}

client.on('connect', () => {
  log('info', 'connected', { url: config.mqttUrl, clientId: `${config.orgId}.${config.deviceId}` });
  // Subscribe before announcing online, so the catch-up command sent on "online" is not missed.
  client.subscribe(commandTopic, { qos: 1 }, (err) => {
    if (err) log('error', 'command subscribe failed', { error: err.message });
    client.publish(statusTopic, JSON.stringify(device.status(true)), { qos: 1, retain: true });
  });
  if (!timer) {
    publishTelemetry();
    timer = setInterval(publishTelemetry, config.intervalMs);
  }
  // Digital inputs are event driven: a change is published at once, not at the next interval.
  inputTimer ??= setInterval(() => {
    if (device.checkInputs()) publishTelemetry();
  }, config.inputCheckMs);
});
client.on('message', (topic, payload, packet) => {
  if (topic !== commandTopic) return;
  const { ack, changed } = device.handleCommand(payload);
  if (!ack) return log('warn', 'unreadable command ignored', { topic });
  // Answer on our own ack topic. A response topic is only honoured if it is that same topic.
  const responseTopic = packet.properties?.responseTopic;
  const replyTo = responseTopic === ackTopic ? responseTopic : ackTopic;
  const correlationData = packet.properties?.correlationData;
  client.publish(replyTo, JSON.stringify(ack), { qos: 1, ...(correlationData ? { properties: { correlationData } } : {}) });
  log('info', 'command', { id: ack.id, state: ack.state, reason: ack.reason, relayOn: device.relay, setpoint: device.output('setpoint') });
  if (changed) publishTelemetry(); // report the new state right away (reported state)
});
client.on('reconnect', () => log('warn', 'reconnecting'));
client.on('error', (err) => log('error', 'mqtt error', { error: err.message }));

function shutdown(signal: string): void {
  log('info', 'shutting down', { signal });
  if (timer) clearInterval(timer);
  if (inputTimer) clearInterval(inputTimer);
  // A clean stop publishes offline itself; the Last Will covers crashes and power loss.
  client.publish(statusTopic, JSON.stringify(device.status(false)), { qos: 1, retain: true }, () => {
    client.end(false, () => process.exit(0));
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
