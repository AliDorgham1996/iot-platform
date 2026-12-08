// [impl REQ-INFRA-005]
// Creates .env from .env.example, replacing every CHANGE_ME with a random secret.
// Never overwrites an existing .env. Usage: node tools/gen-env.mjs
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = '.env';
if (existsSync(target)) {
  console.log('.env already exists; leaving it unchanged.');
  process.exit(0);
}
const lines = readFileSync('.env.example', 'utf8').split(/\r?\n/);
let count = 0;
const out = lines.map((line) => {
  const m = /^([A-Z0-9_]+)=CHANGE_ME$/.exec(line);
  if (!m) return line;
  count += 1;
  // URL-safe characters only, so values never need quoting in shells or URLs.
  return `${m[1]}=${randomBytes(24).toString('base64url')}`;
});
writeFileSync(target, out.join('\n'), { mode: 0o600 });
console.log(`Wrote .env with ${count} generated secrets.`);
