# ADR-0007: Licence constraints and not-doing list

- Status: Accepted
- Date: 2026-12-08

## Context
A sold SaaS must respect third-party licences, and a solo developer must avoid over-building. Research (Dec 2026, not legal advice) found:
- **TimescaleDB:** compression, retention and continuous aggregates are TSL-only. The TSL allows a "value added" SaaS only if users cannot define or modify the schema.
- **EMQX ≥ 5.9:** BSL; clustering or offering it as a service needs a commercial licence.
- **ThingsBoard ≥ 4.4:** BUSL 1.1 (device cap, no white-label).
- **Grafana:** AGPL.

## Decision
- Use the TimescaleDB **TSL image**, self-hosted; never give tenants SQL, raw-SQL Grafana or tenant-defined tables. Use `timescaledb_pre_restore()` for logical restores; no `pg_restore -j`.
- Stay on **Mosquitto**; do not adopt EMQX without written confirmation from EMQ.
- ThingsBoard is a design reference only. Grafana is internal monitoring only, unmodified.
- A licence check runs in CI for all dependencies; recheck licences at every major upgrade.
- **Not doing** until an ADR says otherwise: ASIL/SIL claims, AUTOSAR compliance, Kubernetes, multi-repo/submodules, self-hosted registries, LwM2M server, Matter, Homie, FDO, delta OTA, native SUIT CBOR, OPC UA PubSub, schema-per-tenant DBs, tenant-facing Node-RED, certifications (ISO 27001, SOC 2, IEC 62443) before a customer asks.

## Consequences
Lower legal risk and less scope. Retention as a plan dimension needs retention-class hypertables or deletion jobs. A lawyer must review TSL and CRA/Data Act duties before the first paying tenant.

## Revisit when
A licence changes, a customer requires a skipped standard, or scale exceeds one Mosquitto node.
