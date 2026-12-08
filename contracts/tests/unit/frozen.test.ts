import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// [test REQ-CONTRACTS-007] A released contract never changes silently.
describe('frozen contract v1', () => {
  const dir = new URL('../../include/v1/', import.meta.url);
  const lock = JSON.parse(readFileSync(new URL('frozen.json', dir), 'utf8')) as {
    version: string;
    files: Record<string, string>;
  };
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };

  it('TST-CONTRACTS-006 every v1 file matches its frozen hash', () => {
    const names = readdirSync(dir).filter((n) => n !== 'frozen.json').sort();
    expect(names).toEqual(Object.keys(lock.files).sort());
    for (const name of names) {
      const text = readFileSync(new URL(name, dir), 'utf8').replace(/\r\n/g, '\n');
      const hash = createHash('sha256').update(text).digest('hex');
      expect(hash, `${name} changed: bump the contracts version (and write an ADR if breaking), then run the freeze script`).toBe(lock.files[name]);
    }
  });

  it('TST-CONTRACTS-007 frozen version matches package version', () => {
    expect(lock.version).toBe(pkg.version);
  });
});
