# infra

Local development stack (Docker Compose). Same files will grow into the VPS deployment.

| Service | Image (pinned) | Port (127.0.0.1 only) | Notes |
|---|---|---|---|
| mosquitto | `eclipse-mosquitto:2.1.4-alpine` | 1883 | Dynamic-security plugin; no anonymous access |
| mqtt-provision | same | none | One-shot job: creates device + viewer logins, then exits |
| timescaledb | `timescale/timescaledb:2.32.2-pg17` | 5432 | TSL image (ADR-0007); database `iotp` |
| node-red | `nodered/node-red:5.0.10-24-minimal` | 1880 | Internal only, admin login, exec/file nodes removed |
| db-migrate | same as timescaledb | none | One-shot job: applies `infra/db/migrations`, sets service role passwords, seeds `demo-org/th-001` |
| simulator | built from `services/simulator` | none | One device `th-001` in org `demo-org` |
| ingest | built from `services/ingest` | none | MQTT telemetry → TimescaleDB (ADR-0009) |
| dashboard | built from `services/dashboard` | 8090 | Interim live chart (ADR-0010) |

Run it from the repo root: `make up`, `make ps`, `make logs S=simulator`, `make down`.
How to watch the data: [docs/runbooks/demo-stage-1-2.md](../docs/runbooks/demo-stage-1-2.md).

Keycloak joins this stack in Phase 2, when the API needs it (ADR-0003).
