// [test REQ-INFRA-005] Secrets live only in a generated, git-ignored .env.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url);
const example = readFileSync(new URL('.env.example', root), 'utf8');

describe('.env handling', () => {
  it('TST-INFRA-001 .env.example holds placeholders only for every secret', () => {
    const secrets = example.split('\n').filter((l) => /^IOTP_[A-Z_]*(PASSWORD|SECRET)=/.test(l));
    expect(secrets.length).toBeGreaterThan(0);
    for (const line of secrets) expect(line).toMatch(/=CHANGE_ME$/);
  });

  it('TST-INFRA-002 .env is git-ignored', () => {
    const ignore = readFileSync(new URL('.gitignore', root), 'utf8').split(/\r?\n/);
    expect(ignore).toContain('.env');
    expect(ignore).toContain('!.env.example');
  });

  it('TST-INFRA-003 make env fills every placeholder with a unique random value and never overwrites', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iotp-env-'));
    copyFileSync(new URL('.env.example', root), join(dir, '.env.example'));
    const script = new URL('tools/gen-env.mjs', root).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    execFileSync(process.execPath, [script], { cwd: dir });
    const first = readFileSync(join(dir, '.env'), 'utf8');
    expect(first.split('\n').filter((l) => !l.startsWith('#')).join('\n')).not.toContain('CHANGE_ME');
    const values = first.split('\n').filter((l) => /(PASSWORD|SECRET)=/.test(l)).map((l) => l.split('=')[1]);
    expect(new Set(values).size).toBe(values.length);
    for (const v of values) expect(v.length).toBeGreaterThanOrEqual(32);
    if (process.platform !== 'win32') expect(statSync(join(dir, '.env')).mode & 0o077).toBe(0);
    execFileSync(process.execPath, [script], { cwd: dir });
    expect(readFileSync(join(dir, '.env'), 'utf8')).toBe(first);
  });

  it('TST-INFRA-012 make env adds only variables that are new in .env.example and keeps existing values', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iotp-env-'));
    writeFileSync(join(dir, '.env.example'), 'A_PASSWORD=CHANGE_ME\nB_MODE=demo\n');
    writeFileSync(join(dir, '.env'), 'A_PASSWORD=keep-me\n');
    const script = new URL('tools/gen-env.mjs', root).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    execFileSync(process.execPath, [script], { cwd: dir });
    writeFileSync(join(dir, '.env.example'), 'A_PASSWORD=CHANGE_ME\nB_MODE=demo\nC_SECRET=CHANGE_ME\n');
    execFileSync(process.execPath, [script], { cwd: dir });
    const env = readFileSync(join(dir, '.env'), 'utf8');
    expect(env).toMatch(/^A_PASSWORD=keep-me$/m);
    expect(env).toMatch(/^B_MODE=demo$/m);
    expect(env).toMatch(/^C_SECRET=[A-Za-z0-9_-]{32}$/m);
    expect(env.match(/^B_MODE=/gm)).toHaveLength(1);
  });
});
