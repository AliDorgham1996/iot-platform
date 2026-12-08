# infra: threat model (STRIDE, short)

| Threat | Mitigation | Still open |
|---|---|---|
| Spoofing: anyone on the LAN connects to MQTT/DB/Node-RED | Ports bound to 127.0.0.1; broker and Node-RED need logins | TLS and per-device X.509 before field use (Phase 5) |
| Tampering: broker ACL changed by a device | Only `admin` can use `$CONTROL/dynamic-security`; admin password only in `.env` | Rotate admin password in production |
| Repudiation | Mosquitto and Node-RED audit logs to stdout | Central log store (Loki, internal) later |
| Information disclosure: secrets in git or images | `.env` ignored, `.dockerignore` excludes it, gitleaks pre-commit + CI | Secret store on the VPS |
| Denial of service | Packet size and queue limits on the broker | Per-org rate limits arrive with ingest |
| Elevation of privilege: Node-RED runs shell commands | exec/file nodes removed, no palette installs, internal only | Separate service identity for Node-RED on the broker when a flow needs MQTT |
| Wide dev viewer | `dev-viewer` reads all orgs but cannot publish | Never created outside a laptop; remove from production provisioning |
