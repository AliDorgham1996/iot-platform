// One simulated device: owns seq/boot counters and builds contract v1 payloads.
// [impl REQ-SIM-001] [impl REQ-SIM-003]
import { createValidators, MAX_TELEMETRY_BYTES, type StatusV1, type TelemetryV1 } from '@iotp/contracts';
import { SensorModel } from './sensor-model.js';

const validators = createValidators();

export class InvalidPayloadError extends Error {}

export class SimulatedDevice {
  private seq = 0;
  private readonly model: SensorModel;

  constructor(
    private readonly boot: number,
    private readonly fw: string,
    seed: number,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.model = new SensorModel(seed);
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
      metrics: { temperature: reading.temperature, humidity: reading.humidity },
    };
    this.seq = (this.seq + 1) % 4_294_967_296;
    assertValid('telemetry', validators.telemetry(message), validators.telemetry.errors);
    if (Buffer.byteLength(JSON.stringify(message)) > MAX_TELEMETRY_BYTES) {
      throw new InvalidPayloadError(`telemetry exceeds ${MAX_TELEMETRY_BYTES} bytes`);
    }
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
