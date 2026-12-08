# ADR-0005: Tenant isolation in depth

- Status: Accepted
- Date: 2026-12-08

## Context
The platform pools tenants in one DB and one broker. One missed `WHERE org_id` or one wide MQTT subscription leaks another customer's data. Node-RED's editor runs arbitrary code and is a single-trust runtime. Mosquitto `password_file`/`acl_file` are deprecated in 2.1 and removed in 3.0.

## Decision
- **Database:** Postgres row-level security on `org_id` for every tenant table; the API sets `app.current_org` per request and connects as a role without `BYPASSRLS`. `org_id` leads tenant indexes. Automated cross-tenant leak tests in CI.
- **Broker:** Mosquitto dynamic-security plugin. Per-device identities (X.509 mTLS before field use) and per-service identities with least privilege: ingest subscribe-only on telemetry, API publish-only on `cmd`, ChirpStack scoped to its tenant. No shared superuser. Tight subscribe ACLs.
- **Org from the credential**, never from the topic; ingest cross-checks topic `orgId` with the device record.
- **Node-RED** runs on the internal network only, with `adminAuth`, exec/file nodes removed, one generic versioned flow. Per-project logic is data (JSON Schema/JSONata), never per-tenant flows.
- **Noisy neighbours:** per-org rate limits, payload size and device caps in ingest and API.

## Consequences
Isolation failures fail closed. RLS adds query-plan cost on hypertables, which must be measured. Device provisioning must create dynsec entries.

## Revisit when
A customer requires a dedicated (silo) stack; then deploy a separate Compose stack per that customer.
