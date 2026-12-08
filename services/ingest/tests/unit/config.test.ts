import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

// [test REQ-INGEST-007]
describe('loadConfig', () => {
  it('TST-INGEST-009 requires both passwords and validates numbers', () => {
    expect(() => loadConfig({})).toThrow(/IOTP_INGEST_MQTT_PASSWORD/);
    expect(() => loadConfig({ IOTP_INGEST_MQTT_PASSWORD: 'x' })).toThrow(/IOTP_INGEST_DB_PASSWORD/);
    const cfg = loadConfig({ IOTP_INGEST_MQTT_PASSWORD: 'x', IOTP_INGEST_DB_PASSWORD: 'y' });
    expect(cfg).toMatchObject({ mqttUsername: 'svc-ingest', batchSize: 200, flushMs: 200, db: { user: 'iotp_ingest', database: 'iotp' } });
    expect(() => loadConfig({ IOTP_INGEST_MQTT_PASSWORD: 'x', IOTP_INGEST_DB_PASSWORD: 'y', IOTP_INGEST_BATCH_SIZE: '0' })).toThrow();
  });
});
