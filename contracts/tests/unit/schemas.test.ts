import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createValidators, MAX_TELEMETRY_BYTES } from '../../include/index.js';

const validators = createValidators();
type Kind = keyof typeof validators;

function fixtures(group: 'valid' | 'invalid'): Array<[string, Kind, unknown]> {
  const dir = new URL(`../fixtures/v1/${group}/`, import.meta.url);
  return readdirSync(dir).map((name) => {
    const kind = name.split('-')[0] as Kind;
    return [name, kind, JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as unknown];
  });
}

describe('contract v1 schemas', () => {
  // [test REQ-CONTRACTS-001] [test REQ-CONTRACTS-002] [test REQ-CONTRACTS-003] [test REQ-CONTRACTS-004]
  it.each(fixtures('valid'))('TST-CONTRACTS-001 accepts valid fixture %s', (_name, kind, data) => {
    const validate = validators[kind];
    expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
  });

  // [test REQ-CONTRACTS-006]
  it.each(fixtures('invalid'))('TST-CONTRACTS-002 rejects invalid fixture %s', (_name, kind, data) => {
    expect(validators[kind](data)).toBe(false);
  });

  // [test REQ-CONTRACTS-001]
  it('TST-CONTRACTS-003 example telemetry from the brief fits the 1 KB budget', () => {
    const [, , example] = fixtures('valid').find(([n]) => n === 'telemetry-basic.json')!;
    expect(Buffer.byteLength(JSON.stringify(example))).toBeLessThanOrEqual(MAX_TELEMETRY_BYTES);
  });

  it('every fixture names a known schema', () => {
    for (const [name, kind] of [...fixtures('valid'), ...fixtures('invalid')]) {
      expect(Object.keys(validators), name).toContain(kind);
    }
  });
});
