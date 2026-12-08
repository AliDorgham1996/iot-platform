# infra: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-INFRA-001 | `make up` starts Mosquitto 2.1, TimescaleDB (TSL, pg17), Node-RED and the simulator from pinned images, waits for health, and binds every port to 127.0.0.1. | Phase 0, ADR-0008 |
| REQ-INFRA-002 | The broker refuses anonymous and wrong-password clients; identities come from the dynamic-security plugin. | ADR-0005 |
| REQ-INFRA-003 | Each device identity may publish only its own telemetry/status/ack and subscribe only to its own `cmd`; the dev viewer is read-only. | ADR-0005, §6.2.4 |
| REQ-INFRA-004 | Node-RED requires an admin login, has exec and file nodes removed, cannot install modules, and is internal only. | ADR-0005 |
| REQ-INFRA-005 | Secrets come only from a git-ignored `.env`; `.env.example` holds placeholders; services refuse `CHANGE_ME` values. | §6.2.6 |
| REQ-INFRA-006 | On Windows, double-clicking `start-demo.cmd` checks the requirements (project files, Docker running, Compose, ports, `.env`), gives a fix hint for each failure, then builds and starts the stack and prints the MQTTX settings; `stop-demo.cmd` stops it and deletes data only after typed confirmation. | Ali, 2026-12-08 |
| REQ-INFRA-007 | `open-demo.cmd` (also run at the end of `start-demo.cmd`) opens MQTTX with a ready-made `iotp-local` connection (viewer login and subscriptions from `.env`, one-time import) and opens Node-RED with the admin password on the clipboard; no password is printed or committed. | Ali, 2026-12-08 |
