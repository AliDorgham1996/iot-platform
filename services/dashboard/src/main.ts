// Dashboard entry point. Configuration from IOTP_DASH_* environment variables.
// [impl REQ-DASH-004]
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { SLUG_PATTERN } from '@iotp/contracts';
import pg from 'pg';
import { createCommandClient } from './command-client.js';
import { ReadRepository } from './repository.js';
import { createDashboardServer } from './server.js';

const env = process.env;
const password = env.IOTP_DASH_DB_PASSWORD;
if (!password) throw new Error('Missing environment variable IOTP_DASH_DB_PASSWORD');
const orgId = env.IOTP_DASH_ORG_ID ?? 'demo-org';
if (!SLUG_PATTERN.test(orgId)) throw new Error('IOTP_DASH_ORG_ID must be a slug');
const port = Number(env.IOTP_DASH_PORT ?? '8090');
// On/off goes through the command service; without a token the dashboard stays read-only.
const commandToken = env.IOTP_DASH_COMMAND_TOKEN;
// Boolean metrics shown as digital inputs. Later this list comes from the device type (ADR-0012).
const digitalInputs = (env.IOTP_DASH_DIGITAL_INPUTS ?? 'door_open').split(',').map((s) => s.trim()).filter(Boolean);
if (!digitalInputs.every((m) => /^[a-z][a-z0-9_]{0,31}$/.test(m))) throw new Error('IOTP_DASH_DIGITAL_INPUTS must be metric names');
const commands = commandToken ? createCommandClient(env.IOTP_DASH_COMMAND_URL ?? 'http://localhost:8091', commandToken, orgId) : undefined;

const pool = new pg.Pool({
  host: env.IOTP_DASH_DB_HOST ?? 'localhost',
  port: Number(env.IOTP_DASH_DB_PORT ?? '5432'),
  database: env.IOTP_DASH_DB_NAME ?? 'iotp',
  user: env.IOTP_DASH_DB_USER ?? 'iotp_reader',
  password,
  max: 4,
  application_name: 'iotp-dashboard',
});

const pub = (name: string) => fileURLToPath(new URL(`../../public/${name}`, import.meta.url));
const require = createRequire(import.meta.url);
const server = createDashboardServer(new ReadRepository(pool, orgId), {
  '/': { path: pub('index.html'), type: 'text/html; charset=utf-8' },
  '/app.js': { path: pub('app.js'), type: 'text/javascript; charset=utf-8' },
  '/style.css': { path: pub('style.css'), type: 'text/css; charset=utf-8' },
  '/echarts.min.js': { path: require.resolve('echarts/dist/echarts.min.js'), type: 'text/javascript; charset=utf-8' },
}, 1000, commands, digitalInputs);
server.listen(port, '0.0.0.0', () => console.log(JSON.stringify({ level: 'info', component: 'dashboard', msg: 'listening', port, orgId, commands: Boolean(commands) })));

function shutdown(): void {
  server.close();
  void pool.end().then(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
