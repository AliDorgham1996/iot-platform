# ADR-0004: Device contract and command model

- Status: Accepted
- Date: 2026-12-08

## Context
Firmware cannot be force-updated, so the device contract is the hardest thing to change later. QoS 1 can redeliver, and an offline device can wake up late and execute a stale command. `cmd`/`cmd/ack` alone cannot answer "what should the relay be after reboot?".

## Decision
- **One `contracts/` component** holds JSON Schemas (telemetry, command, ack, shadow) with the major version in `$id`, and an AsyncAPI document of the topic tree. CI validates simulator output and firmware fixtures with Ajv; API and ingest validate against the same files.
- **Topics:** `org/{orgId}/dev/{deviceId}/{telemetry|status|cmd|cmd/ack|shadow/desired|shadow/reported}`.
- **Telemetry** carries `v`, `ts` (required when buffered), per-boot `seq`, `boot` counter, `fw`. DB unique key `(device_id, metric, time)` with `ON CONFLICT DO NOTHING`.
- **Units:** SenML symbols in the device-type schema (`Cel`, `%RH`).
- **Commands:** MQTT 5 message expiry (30 to 60 s), response topic, correlation data = command UUID. Absolute values only (`relay.set {"on": true}`), never toggles. Device keeps a ring of executed IDs.
- **Command states:** `QUEUED, IN_PROGRESS, SUCCEEDED, FAILED, TIMED_OUT, REJECTED` (REJECTED is final).
- **Device shadow:** `desired`, `reported`, `version`; the device converges to `desired` after reconnect or reboot.
- The server accepts majors N and N-1.

## Consequences
Deduplication, offline convergence and safe commands work from the first demo. Export to SenML/WoT/LwM2M later is mechanical. Every contract change needs a version bump and an ADR if breaking.

## Revisit when
A protocol adapter cannot map to this contract without loss.
