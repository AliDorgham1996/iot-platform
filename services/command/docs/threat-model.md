# command: threat model (STRIDE, short)

| Threat | Mitigation |
|---|---|
| Spoofing: a caller commands another tenant's device | Token bound to one org (403); device lookup and writes under RLS (404); TST-E2E-020 |
| Spoofing: a device fakes acks for other devices | Broker ACL: a device publishes only its own `cmd/ack`; acks update only commands of that device |
| Tampering: replayed or late commands | UUID per command, device ring of executed ids, MQTT 5 expiry, device refuses commands older than 60 s |
| Tampering: toggle races, out-of-range outputs | Only absolute values; type, range and step checked against the device type by the service and again by the device |
| Repudiation | Every command row keeps source (`user` / `reconcile`), times, final state and reason |
| Information disclosure | `svc-command` cannot read telemetry over MQTT; DB reads only under RLS; tokens never logged |
| Denial of service | 1 KB request bodies; catch-up only on an "online" status, which only the device itself may publish; per-user rate limits come with Keycloak (Phase 2) |
| Elevation of privilege | `iotp_command` is NOBYPASSRLS, no DELETE; the cross-org expiry function only times out overdue commands |
| CSRF from a browser | The dashboard accepts only same-origin JSON POSTs (Origin and Sec-Fetch-Site checked) |
