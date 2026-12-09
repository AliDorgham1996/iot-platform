import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

const base = { IOTP_CMD_DASH_TOKEN: 't'.repeat(32), IOTP_CMD_MQTT_PASSWORD: 'm', IOTP_CMD_DB_PASSWORD: 'd' };

// [test REQ-CMD-008]
describe('loadConfig', () => {
  it('TST-CMD-006 needs the secrets, refuses CHANGE_ME and short tokens, keeps the TTL in 5..60 s', () => {
    expect(() => loadConfig({})).toThrow(/IOTP_CMD_DASH_TOKEN/);
    expect(() => loadConfig({ ...base, IOTP_CMD_DASH_TOKEN: 'short' })).toThrow(/24 characters/);
    expect(() => loadConfig({ ...base, IOTP_CMD_MQTT_PASSWORD: 'CHANGE_ME' })).toThrow(/CHANGE_ME/);
    const cfg = loadConfig(base);
    expect(cfg).toMatchObject({ mqttUsername: 'svc-command', port: 8091, ttlSeconds: 30, db: { user: 'iotp_command' } });
    expect(cfg.clients).toEqual([{ name: 'dashboard', token: 't'.repeat(32), orgId: 'demo-org' }]);
    expect(() => loadConfig({ ...base, IOTP_CMD_TTL_SECONDS: '120' })).toThrow();
    expect(() => loadConfig({ ...base, IOTP_CMD_DASH_ORG_ID: 'Bad Org' })).toThrow(/slug/);
  });

  // [test REQ-CMD-013]
  it('TST-CMD-018 an optional Node-RED token becomes a second client of the same org', () => {
    const nr = 'n'.repeat(32);
    expect(loadConfig({ ...base, IOTP_CMD_NODERED_TOKEN: nr }).clients).toEqual([
      { name: 'dashboard', token: 't'.repeat(32), orgId: 'demo-org' },
      { name: 'node-red', token: nr, orgId: 'demo-org' },
    ]);
    expect(() => loadConfig({ ...base, IOTP_CMD_NODERED_TOKEN: 'short' })).toThrow(/24 characters/);
    expect(() => loadConfig({ ...base, IOTP_CMD_NODERED_TOKEN: 'CHANGE_ME' })).toThrow(/CHANGE_ME/);
    expect(() => loadConfig({ ...base, IOTP_CMD_NODERED_TOKEN: 't'.repeat(32) })).toThrow(/differ/);
  });
});
