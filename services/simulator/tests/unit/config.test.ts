import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

// [test REQ-SIM-005]
describe('loadConfig', () => {
  it('TST-SIM-007 uses safe defaults and requires a password', () => {
    expect(() => loadConfig({})).toThrow(/IOTP_SIM_MQTT_PASSWORD/);
    const cfg = loadConfig({ IOTP_SIM_MQTT_PASSWORD: 'x', IOTP_SIM_SEED: '5' });
    expect(cfg).toMatchObject({ orgId: 'demo-org', deviceId: 'th-001', username: 'th-001', intervalMs: 5000, seed: 5 });
  });

  it('TST-SIM-008 rejects bad slugs and out-of-range numbers', () => {
    const base = { IOTP_SIM_MQTT_PASSWORD: 'x' };
    expect(() => loadConfig({ ...base, IOTP_SIM_DEVICE_ID: 'TH 1' })).toThrow();
    expect(() => loadConfig({ ...base, IOTP_SIM_ORG_ID: '#' })).toThrow();
    expect(() => loadConfig({ ...base, IOTP_SIM_INTERVAL_MS: '5' })).toThrow();
    expect(() => loadConfig({ ...base, IOTP_SIM_INTERVAL_MS: 'abc' })).toThrow();
  });
});

// [test REQ-SIM-008]
describe('digital input settings', () => {
  it('TST-SIM-013 door change interval and input check period have safe defaults and limits', () => {
    const base = { IOTP_SIM_MQTT_PASSWORD: 'x' };
    expect(loadConfig(base)).toMatchObject({ doorMeanSeconds: 30, inputCheckMs: 1000 });
    expect(() => loadConfig({ ...base, IOTP_SIM_DOOR_MEAN_S: '1' })).toThrow();
    expect(() => loadConfig({ ...base, IOTP_SIM_INPUT_CHECK_MS: '10' })).toThrow();
  });
});
