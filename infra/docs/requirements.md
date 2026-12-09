# infra: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-INFRA-001 | `make up` starts Mosquitto 2.1, TimescaleDB (TSL, pg17), Node-RED and the simulator from pinned images, waits for health, and binds every port to 127.0.0.1 (the broker only opts into the LAN, REQ-INFRA-008). | Phase 0, ADR-0008 |
| REQ-INFRA-002 | The broker refuses anonymous and wrong-password clients; identities come from the dynamic-security plugin. | ADR-0005 |
| REQ-INFRA-003 | Each device identity may publish only its own telemetry/status/ack and subscribe only to its own `cmd`; the dev viewer is read-only. | ADR-0005, §6.2.4 |
| REQ-INFRA-004 | Node-RED requires an admin login, has exec and file nodes removed, cannot install modules, and is internal only. | ADR-0005 |
| REQ-INFRA-005 | Secrets come only from a git-ignored `.env`; `.env.example` holds placeholders; services refuse `CHANGE_ME` values. | §6.2.6 |
| REQ-INFRA-006 | On Windows, double-clicking `start-demo.cmd` checks the requirements (project files, Docker running, Compose, ports, `.env`), gives a fix hint for each failure, then builds and starts the stack and prints the MQTTX settings; `stop-demo.cmd` stops it and deletes data only after typed confirmation. | Ali, 2026-12-08 |
| REQ-INFRA-007 | At the end of `start-demo.cmd`, the start script opens MQTTX with a ready-made `iotp-local` connection (viewer login and subscriptions from `.env`, one-time import), opens Node-RED with the admin password on the clipboard, and opens the demo dashboard last so its tab is in front; no password is printed or committed. | Ali, 2026-12-08 |
| REQ-INFRA-008 | The real ESP32 board is onboarded by configuration only: `.env` holds its device id (`esp-001`) and broker password, provisioning gives it the same per-device identity and ACL as the simulator, the dev seed registers it in the database, and `IOTP_MQTT_BIND=0.0.0.0` opts the broker (only the broker) into the LAN; the default stays 127.0.0.1. | ADR-0013, ADR-0005 |
| REQ-INFRA-009 | Node-RED gets importable starter flows (`infra/node-red/starter-flows.json`): it reads the broker with the read-only `dev-viewer` login, sends commands only through the command service with its own org-bound token, and reads history only through the dashboard's read-only API. Every login and token reaches the flows as an environment variable from `.env`; the flow file holds no secret. | ADR-0005, ADR-0011, Ali 2026-12-09 |
| REQ-DB-001 | Telemetry is stored in a TimescaleDB hypertable, one row per metric reading, with 30-day retention. | ADR-0009 |
| REQ-DB-002 | A reading delivered twice (same org, device, metric, time) is stored once. | ADR-0004 |
| REQ-DB-003 | Row-level security on orgs, devices and telemetry: a session sees and writes only rows of `app.current_org`; with no org it sees nothing. | ADR-0005 |
| REQ-DB-004 | Service roles have no BYPASSRLS, no superuser, and no UPDATE/DELETE on telemetry; the reader cannot write. | ADR-0005, §6.2.4 |
| REQ-DB-005 | Schema changes are SQL files applied once each, in order, in a transaction, by an idempotent job on every start; role passwords come from `.env`. | ADR-0009 |
| REQ-DB-006 | Desired device state (`iotp.device_state`) and command history (`iotp.commands`, ADR-0004 states) are stored under the same RLS rule; the reader can read them, nobody can delete. | ADR-0011 |
| REQ-DB-007 | Role `iotp_command` is NOBYPASSRLS, not superuser, and has no DELETE; its only cross-org action is `iotp.expire_commands()`. | ADR-0005, ADR-0011 |
| REQ-DB-008 | `iotp.desired_outputs` keeps one desired value per device and output channel (number or boolean, version), under RLS; relay values from `iotp.device_state` are copied once and that table is no longer written. | ADR-0012 |
| REQ-DB-009 | Each device row names its device type (`iotp.devices.device_type`, a slug, default `sim-th-node`); the dev seed sets `sim-th-node` for the simulator and `esp32-demo-node` for the ESP32 board, also on an existing database. | ADR-0012 |
