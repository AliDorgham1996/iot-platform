# ADR-0010: Interim demo dashboard

- Status: Accepted
- Date: 2026-12-08
- Requirements: REQ-DASH-001..004

## Context
Stage 3 must show a live chart now. The real dashboard (React app with Keycloak login and widget
plugins, behind the Fastify API) is Phase 2/3 work. Options considered:
- **Node-RED Dashboard:** quick for Ali, but ADR-0005 keeps Node-RED internal and off the hot path,
  and it would query the database with its own logic that we would throw away.
- **Grafana:** AGPL and internal-monitoring only (ADR-0007); not a product surface.
- **A tiny read-only web service** using the same database roles and RLS as the future API.

## Decision
Build `services/dashboard`: Node's built-in `http` server (no framework), one static page with
ECharts (the charting library CLAUDE.md already chose for the web app), served from the package,
no CDN. It reads through `iotp_reader` with `app.current_org` set to one configured org
(`IOTP_DASH_ORG_ID`), offers `/api/history` (TimescaleDB `time_bucket`) and `/api/live`
(Server-Sent Events, polling new rows every second). Bound to 127.0.0.1:8090, strict CSP, no login.

## Consequences
The live chart proves the whole path device → broker → ingest → DB → browser. No login means it
must never leave a laptop. When the API and `apps/web` exist, this service is deleted; its queries
move to the API's repository layer.

## Revisit when
Phase 2 (API + Keycloak) starts, or anyone wants to expose the dashboard beyond localhost.
