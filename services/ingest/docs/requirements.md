# ingest: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-INGEST-001 | Subscribe to `org/+/dev/+/telemetry` (shared subscription) and turn each valid contract v1 message into one row per metric, using `ts` or the receive time. | ADR-0004, ADR-0009 |
| REQ-INGEST-002 | Reject messages with a bad topic, over 1 KB, bad JSON, contract violations or `ts` more than 5 min in the future; publish them to `sys/dead-letter/ingest` with a reason. | §6.1, §6.2.5 |
| REQ-INGEST-003 | Insert in batches (200 rows or 200 ms), per org inside a transaction that sets `app.current_org`; keep and retry a failed batch. Publish-to-row p95 < 1 s. | §6.3, ADR-0005 |
| REQ-INGEST-004 | Accept telemetry only for devices registered under the topic's org. | ADR-0005 |
| REQ-INGEST-005 | The buffer is bounded; when full, the oldest telemetry is dropped and counted. | §6.3 |
| REQ-INGEST-006 | Broker identity `svc-ingest` may only subscribe to the telemetry shared subscription and publish dead letters. | ADR-0005 |
| REQ-INGEST-007 | Configuration only via `IOTP_INGEST_*`; passwords have no defaults. | §9 |
