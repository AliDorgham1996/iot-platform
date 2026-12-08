# contracts: design

- DSN-CONTRACTS-001: Schemas are JSON Schema draft 2020-12 with `additionalProperties: false` at every object we own, so unknown fields are rejected at the boundary (§6.2.5). Implements REQ-CONTRACTS-001..004.
- DSN-CONTRACTS-002: The major version sits in `$id` (`urn:iotp:contracts:telemetry:v1`) and in the payload (`v`). A URN avoids pretending we own a web domain.
- DSN-CONTRACTS-003: Metric names are free snake_case keys here; which metrics a device has, with units (`Cel`, `%RH`), min/max and labels, belongs to the device-type schema (a project-pack extension point), not the transport contract.
- DSN-CONTRACTS-004: Status got its own schema because the topic exists in ADR-0004 and the simulator already uses it as Last Will.
- DSN-CONTRACTS-005: `frozen.json` + `TST-CONTRACTS-006` make an accidental edit of a released contract fail CI (REQ-CONTRACTS-007). Hashes ignore CRLF vs LF so Windows checkouts pass.
- DSN-CONTRACTS-006: The package exports TypeScript from `include/index.ts` (compiled to `dist/`); the raw JSON is also exported (`@iotp/contracts/v1/*`) for non-TS consumers such as firmware test fixtures.
