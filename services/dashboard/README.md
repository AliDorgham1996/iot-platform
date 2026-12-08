# dashboard (interim)

A small read-only web page with live temperature and humidity: http://localhost:8090.
Temporary by design ([ADR-0010](../../docs/adr/0010-interim-demo-dashboard.md)); the real dashboard is `apps/web` in Phase 3.

- `/` page (ECharts, served locally), `/api/devices`, `/api/history?device=th-001&minutes=60`,
  `/api/live?device=th-001` (Server-Sent Events), `/healthz`.
- Reads as `iotp_reader` with row-level security for one org (`IOTP_DASH_ORG_ID`, default `demo-org`).

Configuration: `IOTP_DASH_DB_HOST`, `IOTP_DASH_DB_PASSWORD` (required), `IOTP_DASH_ORG_ID`, `IOTP_DASH_PORT` (8090).
Tests: `make -C services/dashboard test`.
