// Device-type catalogue (ADR-0012): which channels a device type has, and the rules for setting
// an output. Generic code (command service, simulator, dashboard) reads this instead of hard-coding.
// [impl REQ-DT-001] [impl REQ-DT-002] [impl REQ-DT-003] [impl REQ-DT-004]
import { Ajv2020 } from 'ajv/dist/2020.js';
import schema from './device-type.schema.json' with { type: 'json' };
import simThNode from '../types/sim-th-node.json' with { type: 'json' };
import esp32DemoNode from '../types/esp32-demo-node.json' with { type: 'json' };

export type ChannelKind = 'analog_in' | 'analog_out' | 'digital_in' | 'digital_out';

export interface Channel {
  name: string;
  kind: ChannelKind;
  title: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  /** Analogue outputs only: value after a device boot (REQ-DT-005). */
  default?: number;
  labels?: { true: string; false: string };
  command?: string;
  param?: string;
}

export interface OutputChannel extends Channel {
  kind: 'analog_out' | 'digital_out';
  command: string;
  param: string;
}

export interface DeviceType {
  name: string;
  title: string;
  channels: Channel[];
}

export const DEFAULT_DEVICE_TYPE = 'sim-th-node';

const validate = new Ajv2020({ strict: true, strictRequired: false, allErrors: true }).compile<DeviceType>(schema);

/** Checks a declaration against the schema plus rules a schema cannot express. Throws on error. */
export function checkDeviceType(input: unknown): DeviceType {
  if (!validate(input)) throw new Error(`device type is invalid: ${JSON.stringify(validate.errors)}`);
  const names = new Set<string>();
  const commands = new Set<string>();
  for (const c of input.channels) {
    if (names.has(c.name)) throw new Error(`device type ${input.name}: channel ${c.name} declared twice`);
    names.add(c.name);
    if (c.min !== undefined && c.max !== undefined && !(c.min < c.max)) throw new Error(`device type ${input.name}: channel ${c.name} needs min < max`);
    if (c.kind.startsWith('digital') && (c.min !== undefined || c.max !== undefined || c.step !== undefined)) {
      throw new Error(`device type ${input.name}: digital channel ${c.name} cannot have min/max/step`);
    }
    if (c.default !== undefined) {
      if (c.kind !== 'analog_out') throw new Error(`device type ${input.name}: only analogue outputs may have a default (${c.name})`);
      // [impl REQ-DT-005]
      const check = checkOutputValue(c as OutputChannel, c.default);
      if (!check.ok) throw new Error(`device type ${input.name}: default of ${c.name} is ${check.reason}`);
    }
    if (c.command) {
      if (commands.has(c.command)) throw new Error(`device type ${input.name}: command ${c.command} used twice`);
      commands.add(c.command);
    }
  }
  return input;
}

const CATALOGUE = new Map<string, DeviceType>(
  [simThNode, esp32DemoNode].map((t) => [t.name, checkDeviceType(t)] as const),
);

export function getDeviceType(name: string = DEFAULT_DEVICE_TYPE): DeviceType {
  const t = CATALOGUE.get(name);
  if (!t) throw new Error(`unknown device type ${name}`);
  return t;
}

export const isOutput = (c: Channel): c is OutputChannel => c.kind === 'analog_out' || c.kind === 'digital_out';

export function outputs(type: DeviceType): OutputChannel[] {
  return type.channels.filter(isOutput);
}

export function findOutput(type: DeviceType, channel: string): OutputChannel | undefined {
  return outputs(type).find((c) => c.name === channel);
}

export function outputForCommand(type: DeviceType, command: string): OutputChannel | undefined {
  return outputs(type).find((c) => c.command === command);
}

export type ValueCheck = { ok: true; value: number | boolean } | { ok: false; reason: 'bad_type' | 'out_of_range' | 'off_step' };

/** Is `value` an allowed absolute value for this output? Never a toggle, never outside the range. */
export function checkOutputValue(channel: OutputChannel, value: unknown): ValueCheck {
  if (channel.kind === 'digital_out') return typeof value === 'boolean' ? { ok: true, value } : { ok: false, reason: 'bad_type' };
  if (typeof value !== 'number' || !Number.isFinite(value)) return { ok: false, reason: 'bad_type' };
  if (value < (channel.min as number) || value > (channel.max as number)) return { ok: false, reason: 'out_of_range' };
  if (channel.step !== undefined) {
    const steps = (value - (channel.min as number)) / channel.step;
    if (Math.abs(steps - Math.round(steps)) > 1e-6) return { ok: false, reason: 'off_step' };
  }
  return { ok: true, value };
}
