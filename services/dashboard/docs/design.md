# dashboard: design

- DSN-DASH-001: Node `http` server, no framework (ADR-0010). Static files are an explicit allow-list map, so no path traversal is possible. REQ-DASH-003.
- DSN-DASH-002: History uses `time_bucket` so a chart has at most ~500 points per metric. REQ-DASH-001.
- DSN-DASH-003: Live updates: one SSE stream per browser tab; the server polls rows newer than its cursor every second (no MQTT in the browser, no broker credentials in the page). REQ-DASH-002.
- DSN-DASH-004: Every query runs in a `READ ONLY` transaction with `app.current_org` set. REQ-DASH-004.

## Relay switch (stage 4)
The page polls `/api/state` every second and renders wanted vs reported state and the last 10
commands. Buttons send explicit `{"on": true}` / `{"on": false}`, never a toggle. The server
forwards both calls to the command service with `IOTP_DASH_COMMAND_TOKEN`, so the dashboard keeps
its read-only database role (ADR-0010, ADR-0011).
