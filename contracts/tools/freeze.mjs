// [impl REQ-CONTRACTS-007]
// Writes include/v1/frozen.json: the SHA-256 of every v1 file.
// A frozen file may change only with a version bump and, if breaking, an ADR (ADR-0004).
// Run only when you intend to release a new contract version: pnpm --filter @iotp/contracts freeze
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../include/v1/', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const files = {};
for (const name of readdirSync(dir).sort()) {
  if (name === 'frozen.json') continue;
  // Normalise line endings so the hash is the same on Windows and Linux checkouts.
  const text = readFileSync(dir + name, 'utf8').replace(/\r\n/g, '\n');
  files[name] = createHash('sha256').update(text).digest('hex');
}
writeFileSync(dir + 'frozen.json', JSON.stringify({ version: pkg.version, files }, null, 2) + '\n');
console.log(`Froze ${Object.keys(files).length} files at contracts v${pkg.version}`);
