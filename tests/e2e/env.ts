// Loads the repo-root .env so tests use the same generated secrets as the stack.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

export function env(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) throw new Error(`Missing ${name}; run "make env" and "make up" first`);
  return value;
}

export const MQTT_URL = env('IOTP_E2E_MQTT_URL', 'mqtt://localhost:1883');
export const ORG = env('IOTP_SIM_ORG_ID', 'demo-org');
export const DEVICE = env('IOTP_SIM_DEVICE_ID', 'th-001');
export const INTERVAL_MS = Number(env('IOTP_SIM_INTERVAL_MS', '5000'));
