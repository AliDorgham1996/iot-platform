// Command service configuration from IOTP_CMD_* environment variables only.
// [impl REQ-CMD-008] [impl REQ-CMD-013]
import { SLUG_PATTERN } from '@iotp/contracts';

export interface ApiClient {
  name: string;
  token: string;
  orgId: string;
}

export interface CommandConfig {
  mqttUrl: string;
  mqttUsername: string;
  mqttPassword: string;
  db: { host: string; port: number; database: string; user: string; password: string };
  port: number;
  ttlSeconds: number;
  sweepMs: number;
  clients: ApiClient[];
}

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const v = env[name];
  if (v === undefined || v === '') throw new Error(`Missing environment variable ${name}`);
  if (v.startsWith('CHANGE_ME')) throw new Error(`${name} is still CHANGE_ME; run "make env"`);
  return v;
}

function int(env: Env, name: string, fallback: number, min: number, max: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const v = Number(raw);
  if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${name} must be an integer between ${min} and ${max}, got "${raw}"`);
  return v;
}

/** Optional second API client for Node-RED flows, bound to the same org. [impl REQ-CMD-013] */
function nodeRedClient(env: Env, orgId: string, dashToken: string): ApiClient[] {
  const raw = env.IOTP_CMD_NODERED_TOKEN;
  if (raw === undefined || raw === '') return [];
  const token = required(env, 'IOTP_CMD_NODERED_TOKEN');
  if (token.length < 24) throw new Error('IOTP_CMD_NODERED_TOKEN must be at least 24 characters');
  if (token === dashToken) throw new Error('IOTP_CMD_NODERED_TOKEN must differ from the dashboard token');
  return [{ name: 'node-red', token, orgId }];
}

export function loadConfig(env: Env): CommandConfig {
  const dashToken = required(env, 'IOTP_CMD_DASH_TOKEN');
  if (dashToken.length < 24) throw new Error('IOTP_CMD_DASH_TOKEN must be at least 24 characters');
  const dashOrg = env.IOTP_CMD_DASH_ORG_ID ?? 'demo-org';
  if (!SLUG_PATTERN.test(dashOrg)) throw new Error('IOTP_CMD_DASH_ORG_ID must be a slug');
  return {
    mqttUrl: env.IOTP_CMD_MQTT_URL ?? 'mqtt://localhost:1883',
    mqttUsername: env.IOTP_CMD_MQTT_USERNAME ?? 'svc-command',
    mqttPassword: required(env, 'IOTP_CMD_MQTT_PASSWORD'),
    db: {
      host: env.IOTP_CMD_DB_HOST ?? 'localhost',
      port: int(env, 'IOTP_CMD_DB_PORT', 5432, 1, 65535),
      database: env.IOTP_CMD_DB_NAME ?? 'iotp',
      user: env.IOTP_CMD_DB_USER ?? 'iotp_command',
      password: required(env, 'IOTP_CMD_DB_PASSWORD'),
    },
    port: int(env, 'IOTP_CMD_PORT', 8091, 1, 65535),
    // ADR-0004: commands expire after 30 to 60 s; shorter values are allowed for tests.
    ttlSeconds: int(env, 'IOTP_CMD_TTL_SECONDS', 30, 5, 60),
    sweepMs: int(env, 'IOTP_CMD_SWEEP_MS', 1000, 100, 60_000),
    // One API client per caller, each bound to exactly one org (ADR-0011).
    clients: [{ name: 'dashboard', token: dashToken, orgId: dashOrg }, ...nodeRedClient(env, dashOrg, dashToken)],
  };
}
