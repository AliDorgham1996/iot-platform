// One simulated device: owns seq/boot counters and builds contract v1 payloads.
// [impl REQ-SIM-001] [impl REQ-SIM-003] [impl REQ-SIM-006] [impl REQ-SIM-007] [impl REQ-SIM-008] [impl REQ-SIM-009]
import { createValidators, MAX_TELEMETRY_BYTES, type AckV1, type StatusV1, type TelemetryV1 } from '@iotp/contracts';
import { checkOutputValue, getDeviceType, outputForCommand, outputs, type DeviceType } from '@iotp/device-types';
import { DigitalInputModel, SensorModel } from './sensor-model.js';

const validators = createValidators();

export class InvalidPayloadError extends Error {}

/** Executed command ids remembered, so a redelivered command (QoS 1) never runs twice. */
export const EXECUTED_RING_SIZE = 64;
/** Commands older than this are refused even if the broker still delivers them (ADR-0004). */
export const MAX_COMMAND_AGE_MS = 60_000;

export interface CommandOutcome {
  /** Ack to publish, or null when the message cannot be acknowledged (no valid id). */
  ack: AckV1 | null;
  /** True when the relay changed, so the new state should be reported at once. */
  changed: boolean;
}

export class SimulatedDevice {
  private seq = 0;
  private readonly model: SensorModel;
  /**
   * Simulated outputs from the device type (relay_on, setpoint). They start at false / min after
   * every boot; the cloud re-sends the desired values on connect.
   */
  private readonly outputValues = new Map<string, number | boolean>();
  private readonly type: DeviceType = getDeviceType();
  private readonly executed = new Map<string, AckV1>();

  constructor(
    private readonly boot: number,
    private readonly fw: string,
    seed: number,
    private readonly now: () => Date = () => new Date(),
    door?: DigitalInputModel,
  ) {
    this.model = new SensorModel(seed);
    // Digital input "door_open" (a door contact). Own random stream, so readings stay as before.
    this.door = door ?? new DigitalInputModel(seed + 1, 30, 1000);
    for (const o of outputs(this.type)) this.outputValues.set(o.name, o.kind === 'digital_out' ? false : (o.min as number));
  }

  private readonly door: DigitalInputModel;

  /** Samples the digital inputs; true means a change that should be published at once. */
  checkInputs(): boolean {
    return this.door.check();
  }

  /** Next telemetry message, already checked against the contract. Throws if it would break it. */
  nextTelemetry(): TelemetryV1 {
    const reading = this.model.next();
    const message: TelemetryV1 = {
      v: 1,
      ts: this.now().toISOString(),
      seq: this.seq,
      boot: this.boot,
      fw: this.fw,
      metrics: { temperature: reading.temperature, humidity: reading.humidity, door_open: this.door.current, ...Object.fromEntries(this.outputValues) },
    };
    this.seq = (this.seq + 1) % 4_294_967_296;
    assertValid('telemetry', validators.telemetry(message), validators.telemetry.errors);
    if (Buffer.byteLength(JSON.stringify(message)) > MAX_TELEMETRY_BYTES) {
      throw new InvalidPayloadError(`telemetry exceeds ${MAX_TELEMETRY_BYTES} bytes`);
    }
    return message;
  }

  get relay(): boolean {
    return this.outputValues.get('relay_on') === true;
  }

  /** Current value of an output channel (for logs and tests). */
  output(name: string): number | boolean | undefined {
    return this.outputValues.get(name);
  }

  /** Runs one command from .../cmd and returns the ack. Only absolute <output>.set values declared by the device type are accepted. */
  handleCommand(payload: Buffer): CommandOutcome {
    let msg: unknown;
    try {
      msg = JSON.parse(payload.toString('utf8'));
    } catch {
      return { ack: null, changed: false };
    }
    if (!validators.command(msg)) {
      const id = (msg as { id?: unknown } | null)?.id;
      const validId = typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
      return { ack: validId ? this.ack(id, 'REJECTED', 'invalid_command') : null, changed: false };
    }
    const previous = this.executed.get(msg.id);
    if (previous) return { ack: previous, changed: false }; // redelivery: same answer, no second run
    let result: AckV1;
    let changed = false;
    const age = this.now().getTime() - new Date(msg.ts).getTime();
    const channel = outputForCommand(this.type, msg.name);
    const keys = Object.keys(msg.params);
    if (age > MAX_COMMAND_AGE_MS) result = this.ack(msg.id, 'REJECTED', 'expired');
    else if (!channel) result = this.ack(msg.id, 'REJECTED', 'unknown_command');
    else if (keys.length !== 1 || keys[0] !== channel.param) result = this.ack(msg.id, 'REJECTED', 'bad_params');
    else {
      // The device checks the range itself too: it never trusts the cloud blindly (ADR-0006).
      const check = checkOutputValue(channel, msg.params[channel.param]);
      if (!check.ok) result = this.ack(msg.id, 'REJECTED', check.reason === 'bad_type' ? 'bad_params' : check.reason);
      else {
        changed = this.outputValues.get(channel.name) !== check.value;
        this.outputValues.set(channel.name, check.value);
        result = this.ack(msg.id, 'SUCCEEDED');
      }
    }
    this.executed.set(msg.id, result);
    if (this.executed.size > EXECUTED_RING_SIZE) this.executed.delete(this.executed.keys().next().value as string);
    return { ack: result, changed };
  }

  private ack(id: string, state: AckV1['state'], reason?: string): AckV1 {
    const message: AckV1 = { v: 1, id, state, ts: this.now().toISOString(), ...(reason ? { reason } : {}) };
    assertValid('ack', validators.ack(message), validators.ack.errors);
    return message;
  }

  status(online: boolean): StatusV1 {
    const message: StatusV1 = { v: 1, online, ts: this.now().toISOString() };
    assertValid('status', validators.status(message), validators.status.errors);
    return message;
  }
}

function assertValid(kind: string, ok: boolean, errors: unknown): void {
  if (!ok) throw new InvalidPayloadError(`${kind} payload breaks contract v1: ${JSON.stringify(errors)}`);
}
