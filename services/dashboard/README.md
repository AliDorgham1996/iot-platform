# dashboard (interim)

A small web page that draws each device from its device type: live analogue inputs, digital inputs, on/off switches and sliders for its outputs (simulator: door, relay, 0 to 10 V setpoint; ESP32: motion, LED, LED brightness): http://localhost:8090.
Temporary by design ([ADR-0010](../../docs/adr/0010-interim-demo-dashboard.md)); the real dashboard is `apps/web` in Phase 3.

- `/` page (ECharts, served locally), `/api/devices`, `/api/history?device=th-001&minutes=60`,
  `/api/live?device=th-001` (Server-Sent Events), `/healthz`.
- Reads as `iotp_reader` with row-level security for one org (`IOTP_DASH_ORG_ID`, default `demo-org`).
- `/api/devices` lists each device with its type's channels; `/api/inputs?device=…`: the type's digital inputs, current
  state and the last 20 changes, found with a LAG window over the stored booleans.
- `POST /api/output?device=…&channel=setpoint` `{"value": 6.5}`: forwarded to the command service,
  which checks it against the device type.
- `/api/state?device=…` and `POST /api/relay?device=…` `{"on": true}` are forwarded to the command
  service with the dashboard's org-bound token ([ADR-0011](../../docs/adr/0011-device-commands-and-desired-state.md)).
  The relay POST accepts same-origin JSON only. The dashboard itself never writes to the database.

Configuration: `IOTP_DASH_DB_HOST`, `IOTP_DASH_DB_PASSWORD` (required), `IOTP_DASH_ORG_ID`, `IOTP_DASH_PORT` (8090),
`IOTP_DASH_COMMAND_URL` (`http://localhost:8091`), `IOTP_DASH_COMMAND_TOKEN` (without it the relay switch is off).
Tests: `make -C services/dashboard test`.
