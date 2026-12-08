// Fails when a production dependency has a licence outside the allow-list (ADR-0007).
// Dev-only tools are not shipped and are reviewed when added.
import { execFileSync } from 'node:child_process';

const ALLOWED = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'BlueOak-1.0.0', 'Unlicense', 'CC0-1.0', 'Python-2.0']);

const out = execFileSync('pnpm', ['licenses', 'list', '--prod', '--json', '-r'], { encoding: 'utf8', shell: process.platform === 'win32' });
const byLicense = JSON.parse(out);
const bad = [];
let count = 0;
for (const [license, pkgs] of Object.entries(byLicense)) {
  // SPDX "A OR B" is fine when any option is allowed.
  const ok = license.replace(/[()]/g, '').split(/\s+OR\s+/).some((l) => ALLOWED.has(l.trim()));
  for (const p of pkgs) {
    count += 1;
    if (!ok) bad.push(`${p.name}@${(p.versions ?? [p.version]).join(',')}: ${license}`);
  }
}
if (bad.length) {
  console.error(`Licences outside the allow-list:\n  ${bad.join('\n  ')}`);
  process.exit(1);
}
console.log(`Licence check: ${count} production packages, all allowed.`);
