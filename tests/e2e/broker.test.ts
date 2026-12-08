// End-to-end checks: simulator → Mosquitto → subscriber, plus broker isolation.
import { createValidators, deviceTopic } from '@iotp/contracts';
import mqtt, { type IClientOptions, type MqttClient } from 'mqtt';
import { afterEach, describe, expect, it } from 'vitest';
import { DEVICE, env, INTERVAL_MS, MQTT_URL, ORG } from './env.js';

const validators = createValidators();
const clients: MqttClient[] = [];

function connect(opts: IClientOptions): Promise<MqttClient> {
  return new Promise((resolve, reject) => {
    const c = mqtt.connect(MQTT_URL, { protocolVersion: 5, reconnectPeriod: 0, connectTimeout: 5000, ...opts });
    clients.push(c);
    c.once('connect', () => resolve(c));
    c.once('error', reject);
  });
}

const viewer = () => connect({ clientId: `e2e-viewer-${process.pid}-${clients.length}`, username: 'dev-viewer', password: env('IOTP_MQTT_VIEWER_PASSWORD') });

function nextMessage(c: MqttClient, topic: string, timeoutMs: number): Promise<{ topic: string; payload: unknown; retain: boolean } | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    c.on('message', (t, payload, packet) => {
      clearTimeout(timer);
      resolve({ topic: t, payload: JSON.parse(payload.toString()) as unknown, retain: packet.retain });
    });
    c.subscribe(topic, { qos: 1 });
  });
}

afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.endAsync(true)));
});

describe('broker and simulator', () => {
  // [test REQ-SIM-001] [test REQ-INFRA-001]
  it('TST-E2E-001 simulator telemetry arrives and passes contract v1', async () => {
    const c = await viewer();
    const msg = await nextMessage(c, deviceTopic(ORG, DEVICE, 'telemetry'), INTERVAL_MS * 2 + 2000);
    expect(msg, 'no telemetry received').not.toBeNull();
    expect(validators.telemetry(msg!.payload), JSON.stringify(validators.telemetry.errors)).toBe(true);
  });

  // [test REQ-SIM-004]
  it('TST-E2E-002 retained status says the device is online', async () => {
    const c = await viewer();
    const msg = await nextMessage(c, deviceTopic(ORG, DEVICE, 'status'), 3000);
    expect(msg?.retain).toBe(true);
    expect(validators.status(msg?.payload)).toBe(true);
    expect(msg?.payload).toMatchObject({ online: true });
  });

  // [test REQ-INFRA-002]
  it('TST-E2E-003 anonymous and wrong-password connections are refused', async () => {
    await expect(connect({ clientId: 'e2e-anon' })).rejects.toThrow(/Not authorized|not authorised|Bad User Name or Password/i);
    await expect(connect({ clientId: 'e2e-bad', username: 'dev-viewer', password: 'wrong-password' })).rejects.toThrow();
  });

  // [test REQ-INFRA-003]
  it('TST-E2E-004 a device cannot publish as another device', async () => {
    const watcher = await viewer();
    const spoofTopic = deviceTopic(ORG, 'th-999', 'telemetry');
    const received = nextMessage(watcher, spoofTopic, 2500);
    await new Promise((r) => setTimeout(r, 300));
    const dev = await connect({ clientId: `e2e-spoof-${process.pid}`, username: DEVICE, password: env('IOTP_SIM_MQTT_PASSWORD') });
    const spoof = dev.publishAsync(spoofTopic, JSON.stringify({ v: 1, seq: 0, boot: 1, fw: '0.1.0', metrics: { temperature: 99 } }), { qos: 1 });
    await expect(spoof).rejects.toThrow(/Not authorized/i); // MQTT 5 PUBACK reason 0x87
    expect(await received).toBeNull();
  });

  // [test REQ-INFRA-003]
  it('TST-E2E-005 the dev viewer is read-only (cannot send commands)', async () => {
    const dev = await connect({ clientId: `e2e-dev-${process.pid}`, username: DEVICE, password: env('IOTP_SIM_MQTT_PASSWORD') });
    const received = nextMessage(dev, deviceTopic(ORG, DEVICE, 'cmd'), 2500);
    await new Promise((r) => setTimeout(r, 300));
    const v = await viewer();
    await expect(v.publishAsync(deviceTopic(ORG, DEVICE, 'cmd'), JSON.stringify({ v: 1 }), { qos: 1 })).rejects.toThrow(/Not authorized/i);
    expect(await received).toBeNull();
  });

  // [test REQ-INFRA-003]
  it('TST-E2E-006 a device cannot subscribe to other devices', async () => {
    const dev = await connect({ clientId: `e2e-dev2-${process.pid}`, username: DEVICE, password: env('IOTP_SIM_MQTT_PASSWORD') });
    await expect(dev.subscribeAsync('org/#', { qos: 1 })).rejects.toThrow(/Not authorized/i); // SUBACK reason 0x87
    await expect(dev.subscribeAsync(deviceTopic(ORG, 'th-999', 'cmd'), { qos: 1 })).rejects.toThrow(/Not authorized/i);
  });
});
