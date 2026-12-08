import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Parser, fromFile } from '@asyncapi/parser';
import { describe, expect, it } from 'vitest';

// [test REQ-CONTRACTS-005]
describe('AsyncAPI document', () => {
  it('TST-CONTRACTS-008 parses without errors and lists every v1 channel', async () => {
    const path = fileURLToPath(new URL('../../include/v1/asyncapi.yaml', import.meta.url));
    const { document, diagnostics } = await fromFile(new Parser(), path).parse();
    const errors = diagnostics.filter((d) => d.severity === 0);
    expect(errors, JSON.stringify(errors, null, 2)).toEqual([]);
    const addresses = document!.channels().all().map((c) => c.address());
    expect(addresses.sort()).toEqual(
      ['org/{orgId}/dev/{deviceId}/cmd', 'org/{orgId}/dev/{deviceId}/cmd/ack', 'org/{orgId}/dev/{deviceId}/status', 'org/{orgId}/dev/{deviceId}/telemetry'],
    );
    expect(readFileSync(path, 'utf8')).toContain('version: 1.0.0');
  });
});
