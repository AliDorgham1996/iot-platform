# ingest: threat model (STRIDE, short)

| Threat | Mitigation |
|---|---|
| Spoofing: device writes as another tenant | Broker ACL per device; registry check under the topic's org; RLS rejects other-org rows (TST-E2E-015) |
| Tampering: malformed or oversized payloads | 1 KB limit, Ajv strict validation, unknown fields rejected, dead-letter |
| Repudiation | Rows keep `seq`, `boot`, `received_at`; dead letters carry the reason |
| Information disclosure | Role `iotp_ingest` sees only the org it sets per transaction; no logs of payload values on errors beyond the reason |
| Denial of service: message flood | Bounded buffer, batch inserts; per-org rate limits are still to do (ADR-0005) |
| Elevation of privilege | `NOBYPASSRLS`, no UPDATE/DELETE, broker identity subscribe-only |
