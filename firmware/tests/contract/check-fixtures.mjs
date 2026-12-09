// Contract test: the payloads the firmware code builds (written by the host unit tests into
// reports/fixtures/) must pass the contract v1 schemas (ADR-0004), the same files ingest and
// the command service use. Usage (repo root, after make -C firmware test):
//   node firmware/tests/contract/check-fixtures.mjs firmware/reports/fixtures
// [test REQ-FW-006]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createValidators, MAX_TELEMETRY_BYTES } from '../../../contracts/dist/include/index.js';

const dir = process.argv[2] ?? 'firmware/reports/fixtures';
const v = createValidators();
const pick = (name) => (name.startsWith('telemetry') ? v.telemetry : name.startsWith('ack') ? v.ack : name.startsWith('status') ? v.status : null);

const files = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
let failed = 0;
for (const f of files) {
  const text = readFileSync(join(dir, f), 'utf8');
  const validate = pick(f);
  const ok = validate !== null && validate(JSON.parse(text)) && Buffer.byteLength(text) <= MAX_TELEMETRY_BYTES;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${f}${ok ? '' : ` ${JSON.stringify(validate?.errors ?? 'no schema')}`}`);
  if (!ok) failed++;
}
if (files.length < 6) {
  console.error(`expected at least 6 fixtures, found ${files.length}`);
  failed++;
}
console.log(`firmware contract check: ${files.length} payloads, ${failed} failed`);
process.exit(failed ? 1 : 0);
