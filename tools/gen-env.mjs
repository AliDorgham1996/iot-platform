// [impl REQ-INFRA-005]
// Creates .env from .env.example, replacing every CHANGE_ME with a random secret.
// If .env exists, existing values are never changed; only variables that are new in
// .env.example are appended (so older checkouts pick up new services).
// Usage: node tools/gen-env.mjs
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = '.env';
const exampleLines = readFileSync('.env.example', 'utf8').split(/\r?\n/);
// URL-safe characters only, so values never need quoting in shells or URLs.
const secret = () => randomBytes(24).toString('base64url');
const fill = (line) => {
  const m = /^([A-Z0-9_]+)=CHANGE_ME$/.exec(line);
  return m ? `${m[1]}=${secret()}` : line;
};

if (!existsSync(target)) {
  const out = exampleLines.map(fill);
  writeFileSync(target, out.join('\n'), { mode: 0o600 });
  console.log(`Wrote .env with ${exampleLines.filter((l) => l.endsWith('=CHANGE_ME')).length} generated secrets.`);
  process.exit(0);
}

const current = readFileSync(target, 'utf8');
const have = new Set(current.split(/\r?\n/).map((l) => /^([A-Z0-9_]+)=/.exec(l)?.[1]).filter(Boolean));
const missing = exampleLines.filter((l) => {
  const key = /^([A-Z0-9_]+)=/.exec(l)?.[1];
  return key && !have.has(key);
});
if (missing.length === 0) {
  console.log('.env already exists and is complete; leaving it unchanged.');
  process.exit(0);
}
const prefix = current.endsWith('\n') || current === '' ? '' : '\n';
appendFileSync(target, `${prefix}# Added by make env on ${new Date().toISOString().slice(0, 10)}\n${missing.map(fill).join('\n')}\n`);
console.log(`Added ${missing.length} new variable(s) to .env: ${missing.map((l) => l.split('=')[0]).join(', ')}`);
