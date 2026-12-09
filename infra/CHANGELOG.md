# Changelog: infra

## 0.6.0 (unreleased)
- Node-RED starter flows (`infra/node-red/starter-flows.json`) and the variables they read: read-only broker login, command token, org and ESP32 device id.
- New `.env` variable `IOTP_NODERED_COMMAND_TOKEN` (added by start-demo / make env).

## 0.5.0 (unreleased)
- Migration 0004: `iotp.devices.device_type`; the seed sets `esp32-demo-node` for the ESP32 board.
- Real ESP32 board `esp-001`: broker identity, access rules and device row from `.env` (`IOTP_ESP_DEVICE_ID`, `IOTP_ESP_MQTT_PASSWORD`); provisioning refuses `CHANGE_ME`.
- `IOTP_MQTT_BIND` (default `127.0.0.1`) lets the broker listen on the LAN for the board.
- Migration 0003: `iotp.desired_outputs` (desired value per output channel, RLS); relay values copied from `device_state`.
- Shared Dockerfile also copies `device-types/`.

## 0.4.0 (unreleased)
- Compose passes `IOTP_SIM_DOOR_MEAN_S` to the simulator (door contact, digital input).

## 0.3.0 (unreleased)
- Migration 0002: `iotp.device_state` and `iotp.commands` under RLS, role `iotp_command`, `iotp.expire_commands()`.
- Compose: command service on 127.0.0.1:8091; the dashboard gets the command token.
- Broker identity `svc-command` (publish `cmd`, read `cmd/ack` and `status`).
- start-demo.cmd checks port 8091.

## 0.2.0 (unreleased)
- Database migrations (`infra/db`), tenant tables with row-level security, telemetry hypertable, 30-day retention.
- Compose: db-migrate job, ingest and dashboard services; one shared Node service Dockerfile.
- Broker identity `svc-ingest`; dev-viewer may read dead letters.
- start-demo.cmd adds new `.env` settings automatically and opens the dashboard.

## 0.1.0 (unreleased)
- Compose dev stack: Mosquitto 2.1.4 (dynamic security), TimescaleDB 2.32.2 on PostgreSQL 17, Node-RED 5.0.10, simulator.
- Per-device and read-only viewer broker identities created by an idempotent provisioning job.
