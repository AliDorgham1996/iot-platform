# ADR-0009: Telemetry storage model

- Status: Accepted
- Date: 2026-12-08
- Requirements: REQ-DB-001..005, REQ-INGEST-001..007

## Context
Demo stage 3 stores device telemetry. The contract (ADR-0004) lets each device type define its own
metrics, values can be numbers, booleans or short strings, QoS 1 can deliver a message twice, and
tenants share one database (ADR-0005). Ali is new to databases, so the schema must stay simple to read.

## Decision
- **Narrow table** `iotp.telemetry`: one row per metric reading (`time, org_id, device_id, metric,
  value_num | value_bool | value_text, seq, boot, received_at`). A new metric needs no schema change.
- **TimescaleDB hypertable** on `time` (1-day chunks), unique key `(org_id, device_id, metric, time)`
  with `ON CONFLICT DO NOTHING` for duplicates. `org_id` leads the index.
- **Row-level security** on `orgs`, `devices`, `telemetry` (`ENABLE` + `FORCE`): rows are visible only
  when `app.current_org` matches. Unset means nothing is visible (fails closed).
- **Roles:** `postgres` only runs migrations. `iotp_ingest` (select registry, select + insert telemetry)
  and `iotp_reader` (select) are `NOBYPASSRLS`, with no update or delete rights. Passwords come from `.env`.
- **Migrations are plain SQL files** in `infra/db/migrations/NNNN_name.sql`, applied once each, in a
  transaction, by a small `psql` script (`infra/db/migrate.sh`) recorded in `public.schema_migrations`.
  A released migration is never edited; a change is a new file. No migration framework yet (YAGNI).
- **Retention:** 30 days for raw telemetry via `add_retention_policy` (TimescaleDB TSL, allowed self-hosted
  per ADR-0007). Per-plan retention and continuous aggregates come with metering.
- **Device registry:** ingest accepts telemetry only for devices in `iotp.devices` under the topic's org;
  the development seed registers `demo-org/th-001`. Provisioning from project packs comes in Phase 4.
- **Ingest** is a TypeScript service: MQTT 5 shared subscription `$share/ingest/...` (scales by adding
  instances), Ajv validation against contract v1, bounded batching (200 rows or 200 ms), dead-letter topic
  `sys/dead-letter/ingest` with a reason.

## Consequences
Queries filter by `metric` and pivot in the API or UI. RLS costs a little per query; publish-to-row p95
measured at well under the 1 s budget in the e2e test. Messages buffered in ingest are lost if it crashes
before the flush (at most 200 ms of data); acceptable for the demo, revisit with a persistent queue if needed.

## Revisit when
Query cost of the narrow table hurts dashboards (then add continuous aggregates), or a tenant needs a
different retention than 30 days.
