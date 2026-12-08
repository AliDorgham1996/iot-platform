// Command flow: store desired state and the command, publish it with MQTT 5 expiry, track acks,
// time out unanswered commands, and re-send the desired value when a device comes back online.
// [impl REQ-CMD-001] [impl REQ-CMD-002] [impl REQ-CMD-003] [impl REQ-CMD-004] [impl REQ-CMD-007]
import { randomUUID } from 'node:crypto';
import { createValidators, deviceTopic } from '@iotp/contracts';
import { buildRelayCommand, decodeAck, HttpError, nextState, RELAY_SET } from './model.js';
import type { CommandRepository, DeviceView } from './repository.js';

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

type Repo = Pick<CommandRepository, 'deviceExists' | 'create' | 'commandState' | 'setState' | 'desired' | 'view' | 'expire'>;
type Logger = (level: 'info' | 'warn' | 'error', msg: string, fields?: Record<string, unknown>) => void;

export interface SendResult {
  id: string;
  state: 'QUEUED' | 'FAILED';
  desiredOn: boolean;
  expiresAt: string;
}

export class CommandService {
  /** Last status seen per "org/device" (retained status messages arrive on connect). */
  private readonly online = new Map<string, boolean>();

  constructor(
    private readonly repo: Repo,
    private readonly publisher: Publisher,
    private readonly ttlSeconds: number,
    private readonly log: Logger,
    private readonly now: () => Date = () => new Date(),
    private readonly newId: () => string = randomUUID,
  ) {}

  /** Sets the desired relay value and sends it. `reconcile` re-sends without changing desired. */
  async setRelay(orgId: string, deviceId: string, on: boolean, source: 'user' | 'reconcile' = 'user'): Promise<SendResult> {
    if (!(await this.repo.deviceExists(orgId, deviceId))) throw new HttpError(404, 'device not found');
    const createdAt = this.now();
    const expiresAt = new Date(createdAt.getTime() + this.ttlSeconds * 1000);
    const cmd = buildRelayCommand(this.newId(), on, createdAt);
    await this.repo.create({
      id: cmd.id, orgId, deviceId, name: RELAY_SET, params: cmd.params, source, createdAt, expiresAt,
      ...(source === 'user' ? { desiredOn: on } : {}),
    });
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
      return { id: cmd.id, state: 'FAILED', desiredOn: on, expiresAt: expiresAt.toISOString() };
    }
    this.log('info', 'command sent', { orgId, deviceId, id: cmd.id, on, source });
    return { id: cmd.id, state: 'QUEUED', desiredOn: on, expiresAt: expiresAt.toISOString() };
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

  /** Status from org/{org}/dev/{device}/status. On "online", re-send the desired value (catch-up). */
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
    if (!(await this.repo.deviceExists(orgId, deviceId))) return;
    // Always re-send, even if a command is still open: with a clean session the broker did not
    // keep it for the device, so it may never arrive. relay.set is absolute, so a repeat is harmless.
    const desiredOn = await this.repo.desired(orgId, deviceId);
    if (desiredOn === null) return;
    await this.setRelay(orgId, deviceId, desiredOn, 'reconcile');
  }

  /** Marks unanswered commands TIMED_OUT once their expiry has passed. */
  async sweep(): Promise<number> {
    const expired = await this.repo.expire();
    for (const e of expired) this.log('info', 'command timed out', e);
    return expired.length;
  }

  async view(orgId: string, deviceId: string): Promise<DeviceView & { online: boolean | null }> {
    if (!(await this.repo.deviceExists(orgId, deviceId))) throw new HttpError(404, 'device not found');
    const v = await this.repo.view(orgId, deviceId);
    return { ...v, online: this.online.get(`${orgId}/${deviceId}`) ?? null };
  }
}
