// Simulator configuration, read only from IOTP_SIM_* environment variables (CLAUDE.md §9, §10).
// [impl REQ-SIM-005] [impl REQ-SIM-008]
import { SLUG_PATTERN } from '@iotp/contracts';

export interface SimConfig {
  mqttUrl: string;
  username: string;
  password: string;
  orgId: string;
  deviceId: string;
  intervalMs: number;
  boot: number;
  fw: string;
  seed: number;
  /** Mean time between door contact changes (digital input), in seconds. */
  doorMeanSeconds: number;
  /** How often digital inputs are sampled; a change is published at once. */
  inputCheckMs: number;
}

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const value = env[name];
  if (value === undefined || value === '') throw new Error(`Missing environment variable ${name}`);
  return value;
}

function integer(env: Env, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}, got "${raw}"`);
  }
  return value;
}

export function loadConfig(env: Env): SimConfig {
  const orgId = env.IOTP_SIM_ORG_ID ?? 'demo-org';
  const deviceId = env.IOTP_SIM_DEVICE_ID ?? 'th-001';
  for (const [name, value] of [['IOTP_SIM_ORG_ID', orgId], ['IOTP_SIM_DEVICE_ID', deviceId]] as const) {
    if (!SLUG_PATTERN.test(value)) throw new Error(`${name} "${value}" must match ${SLUG_PATTERN.source}`);
  }
  return {
    mqttUrl: env.IOTP_SIM_MQTT_URL ?? 'mqtt://localhost:1883',
    username: env.IOTP_SIM_MQTT_USERNAME ?? deviceId,
    password: required(env, 'IOTP_SIM_MQTT_PASSWORD'),
    orgId,
    deviceId,
    intervalMs: integer(env, 'IOTP_SIM_INTERVAL_MS', 5000, 100, 3_600_000),
    boot: integer(env, 'IOTP_SIM_BOOT', 1, 0, 4_294_967_295),
    fw: env.IOTP_SIM_FW ?? '0.1.0',
    seed: integer(env, 'IOTP_SIM_SEED', Date.now() % 2_147_483_647, 0, 2_147_483_647),
    doorMeanSeconds: integer(env, 'IOTP_SIM_DOOR_MEAN_S', 30, 2, 86_400),
    inputCheckMs: integer(env, 'IOTP_SIM_INPUT_CHECK_MS', 1000, 100, 60_000),
  };
}
