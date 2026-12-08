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

  it('TST-INFRA-013 every repo file the start script checks for exists', () => {
    const ps1 = read('tools/windows/start-demo.ps1');
    const paths = [...ps1.matchAll(/Join-Path \$RepoRoot '([^']+)'/g)].map((m) => m[1].replaceAll('\\', '/'));
    expect(paths).toContain('infra/docker/node-service.Dockerfile');
    for (const p of paths.filter((x) => /\.[A-Za-z]+$/.test(x) && !x.startsWith('.env') && !x.startsWith('logs/') && !x.startsWith('.local/'))) {
      expect(() => read(p), p).not.toThrow();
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
    const ignored = read('.gitignore').split(/\r?\n/);
    expect(ignored).toContain('logs/');
    expect(ignored).toContain('.local/');
  });

  it('TST-INFRA-009 stop script deletes data only after typed confirmation', () => {
    const ps1 = read('tools/windows/stop-demo.ps1');
    expect(ps1).toMatch(/Read-Host 'Type DELETE to confirm'/);
    expect(ps1.indexOf("$composeArgs += '-v'")).toBeGreaterThan(ps1.indexOf("-ne 'DELETE'"));
  });

  // [test REQ-INFRA-007]
  it('TST-INFRA-010 no script prints a password; open-demo writes secrets only under .local/', () => {
    for (const ps1 of [...Object.values(scripts).map((p) => p.replaceAll('\\', '/')), 'tools/windows/open-demo.ps1']) {
      for (const line of read(ps1).split(/\r?\n/).filter((l) => /Write-(Host|Output)/.test(l))) {
        expect(line, `${ps1}: ${line.trim()}`).not.toMatch(/PASSWORD|SECRET|\$connection|\$json/);
      }
    }
    const open = read('tools/windows/open-demo.ps1');
    expect(open).toMatch(/\$LocalDir\s+= Join-Path \$RepoRoot '\.local'/);
    expect(open).toMatch(/\$ImportFile\s+= Join-Path \$LocalDir/);
  });

  // [test REQ-INFRA-007]
  it('TST-INFRA-011 the MQTTX connection has the fields MQTTX requires and a fixed id', () => {
    const open = read('tools/windows/open-demo.ps1');
    for (const field of ['id', 'name', 'clientId', 'host', 'port', 'username', 'password', 'mqttVersion', 'subscriptions', 'isCollection']) {
      expect(open).toMatch(new RegExp(`^\\s+${field}\\s+=`, 'm'));
    }
    expect(open).toMatch(/\$ConnectionId = '[0-9a-f-]{36}'/);
    expect(open).toContain("port               = 1883");
    expect(open).toContain('ConvertTo-Json -InputObject @($connection)');
  });

  // [test REQ-INFRA-007]
  it('TST-INFRA-014 the dashboard opens last (tab in front), after its health check, and every open is logged', () => {
    const open = read('tools/windows/open-demo.ps1');
    const nodeRed = open.indexOf("Open-Url 'http://localhost:1880/'");
    const dash = open.indexOf('Open-Url $DashboardUrl');
    expect(nodeRed).toBeGreaterThan(0);
    expect(dash).toBeGreaterThan(nodeRed);
    expect(open).toContain("$DashboardUrl = 'http://localhost:8090/'");
    expect(open.indexOf('http://127.0.0.1:8090/healthz')).toBeLessThan(dash);
    expect(open).not.toMatch(/Start-Process '?http/); // every URL goes through Open-Url
    const fn = open.slice(open.indexOf('function Open-Url'), open.indexOf('Set-Location'));
    expect(fn).toMatch(/Write-Log "open: Start-Process \$Url ok"/);
    expect(fn).toContain("Start-Process -FilePath 'explorer.exe' -ArgumentList $Url");
    expect(open).toContain("Join-Path $RepoRoot 'logs\\open-demo.log'");
  });
});
