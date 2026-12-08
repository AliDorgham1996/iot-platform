# ingest: design

- DSN-INGEST-001: `decode.ts` is pure (topic + bytes → rows or a reason), so the rules are unit-tested without a broker or DB. REQ-INGEST-001/002.
- DSN-INGEST-002: `Batcher` flushes by size or time, serialises flushes, re-queues a failed batch (still bounded) and retries after ≥1 s. REQ-INGEST-003/005.
- DSN-INGEST-003: `TelemetryRepository` groups rows by org and inserts each group with one `INSERT ... SELECT unnest(...) ON CONFLICT DO NOTHING` inside a transaction that sets `app.current_org`. RLS rejects a row whose org differs. REQ-INGEST-003, REQ-DB-002/003.
- DSN-INGEST-004: `CachedRegistry` caches device existence 30 s (unknown: 5 s). REQ-INGEST-004.
- DSN-INGEST-005: MQTT 5 shared subscription `$share/ingest/...`, QoS 1; more instances share the load without code changes.
- DSN-INGEST-006: Messages are acknowledged on receipt (mqtt.js default), so up to one flush interval can be lost on a crash (ADR-0009).
