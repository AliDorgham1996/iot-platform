// Command flow: store the desired value and the command, publish it with MQTT 5 expiry, track acks,
// time out unanswered commands, and re-send desired values when a device comes back online.
// Which outputs exist, and which values are allowed, comes from the device type (ADR-0012).
// Each device uses its own type from the registry (iotp.devices.device_type).
// [impl REQ-CMD-001] [impl REQ-CMD-002] [impl REQ-CMD-003] [impl REQ-CMD-004] [impl REQ-CMD-007] [impl REQ-CMD-010] [impl REQ-CMD-011] [impl REQ-CMD-012]
import { randomUUID } from 'node:crypto';
import { createValidators, deviceTopic } from '@iotp/contracts';
import { checkOutputValue, findOutput, getDeviceType, outputs, type Channel, type DeviceType, type OutputChannel } from '@iotp/device-types';
import { buildCommand, decodeAck, HttpError, nextState, RELAY_CHANNEL } from './model.js';
import type { CommandRepository, DeviceView, OutputValue } from './repository.js';

const validators = createValidators();

export interface PublishOptions {
  expirySeconds: number;
  responseTopic: string;
  correlationData: Buffer;
}

export interface Publisher {
  readonly connected: boolean;
  publish(topic: string, payload: string, options: PublishOptions): Promise<void>;
}

type Repo = Pick<CommandRepository, 'deviceType' | 'create' | 'commandState' | 'setState' | 'desired' | 'view' | 'expire'>;
type Logger = (level: 'info' | 'warn' | 'error', msg: string, fields?: Record<string, unknown>) => void;

export interface SendResult {
  id: string;
  state: 'QUEUED' | 'FAILED';
  channel: string;
  value: OutputValue;
  expiresAt: string;
}

export interface FullView extends DeviceView {
  online: boolean | null;
  /** The device's type (name and title). */
  deviceType: { name: string; title: string };
  /** Every channel of the device type, inputs included, so a UI can draw its cards. */
  channels: Channel[];
  /** The device type's output declarations, so a UI can draw switches and sliders. */
  declared: OutputChannel[];
  /** Relay shortcut kept for the stage 4 dashboard and tests. */
  desiredOn: boolean | null;
  reportedOn: boolean | null;
}

export class CommandService {
  /** Last status seen per "org/device" (retained status messages arrive on connect). */
  private readonly online = new Map<string, boolean>();

  constructor(
    private readonly repo: Repo,
    private readonly publisher: Publisher,
    private readonly ttlSeconds: number,
    private readonly log: Logger,
    /** Looks up a device type by name; throws for an unknown name. */
    private readonly typeByName: (name: string) => DeviceType = getDeviceType,
    private readonly now: () => Date = () => new Date(),
    private readonly newId: () => string = randomUUID,
  ) {}

  /**
   * The type of a registered device, or null if the device is unknown in this org. A device whose
   * type is not in the catalogue gets no commands at all (fail safe), with a 409.
   */
  private async typeOf(orgId: string, deviceId: string): Promise<DeviceType | null> {
    const name = await this.repo.deviceType(orgId, deviceId);
    if (name === null) return null;
    try {
      return this.typeByName(name);
    } catch {
      throw new HttpError(409, 'unknown device type');
    }
  }

  /** Sets the desired value of one output and sends it. `reconcile` re-sends without changing desired. */
  async setOutput(orgId: string, deviceId: string, channelName: string, raw: unknown, source: 'user' | 'reconcile' = 'user'): Promise<SendResult> {
    const type = await this.typeOf(orgId, deviceId);
    if (!type) throw new HttpError(404, 'device not found');
    const channel = findOutput(type, channelName);
    if (!channel) throw new HttpError(404, 'unknown output channel');
    const check = checkOutputValue(channel, raw);
    if (!check.ok) throw new HttpError(400, check.reason);
    const value = check.value;
    const createdAt = this.now();
    const expiresAt = new Date(createdAt.getTime() + this.ttlSeconds * 1000);
    const cmd = buildCommand(this.newId(), channel.command, { [channel.param]: value }, createdAt);
    await this.repo.create({
      id: cmd.id, orgId, deviceId, name: cmd.name, params: cmd.params, source, createdAt, expiresAt,
      ...(source === 'user' ? { desired: { channel: channel.name, value } } : {}),
    });
    const result = { id: cmd.id, channel: channel.name, value, expiresAt: expiresAt.toISOString() };
    try {
      if (!this.publisher.connected) throw new Error('broker not connected');
      await this.publisher.publish(deviceTopic(orgId, deviceId, 'cmd'), JSON.stringify(cmd), {
        expirySeconds: this.ttlSeconds,
        responseTopic: deviceTopic(orgId, deviceId, 'cmd/ack'),
        correlationData: Buffer.from(cmd.id),
      });
    } catch (err) {
      // Desired state is kept: the device still gets it when it (or the broker) comes back.
      await this.repo.setState(orgId, deviceId, cmd.id, 'FAILED', 'publish_failed');
      this.log('warn', 'command publish failed', { orgId, deviceId, id: cmd.id, error: (err as Error).message });
      return { ...result, state: 'FAILED' };
    }
    this.log('info', 'command sent', { orgId, deviceId, id: cmd.id, channel: channel.name, value, source });
    return { ...result, state: 'QUEUED' };
  }

  /** Stage 4 shortcut: the relay is the `relay_on` digital output. */
  setRelay(orgId: string, deviceId: string, on: boolean, source: 'user' | 'reconcile' = 'user'): Promise<SendResult> {
    return this.setOutput(orgId, deviceId, RELAY_CHANNEL, on, source);
  }

  /** Ack from org/{org}/dev/{device}/cmd/ack. Only commands of that same device can be updated. */
  async onAck(orgId: string, deviceId: string, payload: Buffer): Promise<void> {
    const decoded = decodeAck(payload);
    if (!decoded.ok) return this.log('warn', 'ack rejected', { orgId, deviceId, reason: decoded.reason });
    const { ack } = decoded;
    const current = await this.repo.commandState(orgId, deviceId, ack.id);
    if (current === null) return this.log('warn', 'ack for unknown command', { orgId, deviceId, id: ack.id });
    const next = nextState(current, ack.state);
    if (next === null) return this.log('info', 'ack ignored, command already final', { orgId, deviceId, id: ack.id, current, ack: ack.state });
    await this.repo.setState(orgId, deviceId, ack.id, next, ack.reason ?? null);
    this.log('info', 'command acked', { orgId, deviceId, id: ack.id, state: next, reason: ack.reason });
  }

  /** Status from org/{org}/dev/{device}/status. On "online", re-send every desired output (catch-up). */
  async onStatus(orgId: string, deviceId: string, payload: Buffer): Promise<void> {
    let msg: unknown;
    try {
      msg = JSON.parse(payload.toString('utf8'));
    } catch {
      return;
    }
    if (!validators.status(msg)) return;
    this.online.set(`${orgId}/${deviceId}`, msg.online);
    if (!msg.online) return;
    const type = await this.typeOf(orgId, deviceId).catch(() => null);
    if (!type) return;
    // Always re-send, even if a command is still open: with a clean session the broker did not
    // keep it for the device, so it may never arrive. Values are absolute, so a repeat is harmless.
    for (const d of await this.repo.desired(orgId, deviceId)) {
      if (!findOutput(type, d.channel)) continue; // not an output of this device's type
      await this.setOutput(orgId, deviceId, d.channel, d.value, 'reconcile').catch((err: Error) =>
        this.log('warn', 'catch-up skipped', { orgId, deviceId, channel: d.channel, error: err.message }),
      );
    }
  }

  /** Marks unanswered commands TIMED_OUT once their expiry has passed. */
  async sweep(): Promise<number> {
    const expired = await this.repo.expire();
    for (const e of expired) this.log('info', 'command timed out', e);
    return expired.length;
  }

  async view(orgId: string, deviceId: string): Promise<FullView> {
    const type = await this.typeOf(orgId, deviceId);
    if (!type) throw new HttpError(404, 'device not found');
    const declared = outputs(type);
    const v = await this.repo.view(orgId, deviceId, declared.map((c) => c.name));
    const relay = v.outputs.find((o) => o.channel === RELAY_CHANNEL);
    return {
      ...v,
      deviceType: { name: type.name, title: type.title },
      channels: type.channels,
      declared,
      online: this.online.get(`${orgId}/${deviceId}`) ?? null,
      desiredOn: typeof relay?.desired === 'boolean' ? relay.desired : null,
      reportedOn: typeof relay?.reported === 'boolean' ? relay.reported : null,
    };
  }
}
