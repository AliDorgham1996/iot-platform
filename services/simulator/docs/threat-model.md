# simulator: threat model (STRIDE, short)

| Threat | Mitigation |
|---|---|
| Spoofing: simulator credentials reused to impersonate another device | Broker ACL lets the `th-001` identity publish only under `org/demo-org/dev/th-001/` (TST-E2E-004) |
| Tampering: malformed payloads | Self-validation before publish (REQ-SIM-003); ingest validates again |
| Information disclosure: password in logs | Logger never receives config secrets |
| Denial of service: publish flood | Interval floor 100 ms; broker limits (`max_packet_size`, queues) |
| Elevation of privilege: subscribe to other devices | Broker denies (TST-E2E-006) |
| Tampering: replayed or stale commands | Ring of executed ids, refuses commands older than 60 s, broker message expiry |
| Spoofing: response topic points elsewhere | Acks go only to the device's own `cmd/ack` topic (also enforced by the broker ACL) |
