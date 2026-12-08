// [test REQ-INFRA-006] Static checks of the Windows double-click scripts.
// They cannot run on Linux/macOS CI; these checks catch the usual breakages.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const scripts = {
  'start-demo.cmd': 'tools\\windows\\start-demo.ps1',
  'stop-demo.cmd': 'tools\\windows\\stop-demo.ps1',
};

describe('Windows start/stop scripts', () => {
  it('TST-INFRA-004 each .cmd launches an existing PowerShell script and keeps the window open', () => {
    for (const [cmd, ps1] of Object.entries(scripts)) {
      const text = read(cmd);
      expect(text).toContain(ps1);
      expect(text).toMatch(/^pause\r?$/m);
      expect(() => read(ps1.replaceAll('\\', '/'))).not.toThrow();
    }
  });

  it('TST-INFRA-005 scripts are ASCII (Windows PowerShell 5.1 reads BOM-less files as ANSI)', () => {
    for (const file of [...Object.keys(scripts), ...Object.values(scripts).map((p) => p.replaceAll('\\', '/'))]) {
      expect([...read(file)].every((c) => c.charCodeAt(0) < 128), file).toBe(true);
    }
  });

  it('TST-INFRA-006 start script checks every port the stack publishes', () => {
    const ps1 = read('tools/windows/start-demo.ps1');
    const published = [...read('infra/compose/compose.yaml').matchAll(/"127\.0\.0\.1:(\d+):\d+"/g)].map((m) => m[1]);
    expect(published.length).toBeGreaterThan(0);
    for (const port of published) expect(ps1).toContain(`Port = ${port};`);
  });

  it('TST-INFRA-007 start script generates .env with the same placeholder rule as tools/gen-env.mjs', () => {
    expect(read('tools/windows/start-demo.ps1')).toContain("'^([A-Z0-9_]+)=CHANGE_ME$'");
    expect(read('tools/gen-env.mjs')).toContain('/^([A-Z0-9_]+)=CHANGE_ME$/');
  });

  it('TST-INFRA-008 .cmd and .ps1 files are checked out with CRLF and logs are git-ignored', () => {
    const attrs = read('.gitattributes');
    expect(attrs).toMatch(/^\*\.cmd text eol=crlf$/m);
    expect(attrs).toMatch(/^\*\.ps1 text eol=crlf$/m);
    expect(read('.gitignore').split(/\r?\n/)).toContain('logs/');
  });

  it('TST-INFRA-009 stop script deletes data only after typed confirmation', () => {
    const ps1 = read('tools/windows/stop-demo.ps1');
    expect(ps1).toMatch(/Read-Host 'Type DELETE to confirm'/);
    expect(ps1.indexOf("$composeArgs += '-v'")).toBeGreaterThan(ps1.indexOf("-ne 'DELETE'"));
  });
});
