# contracts: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-CONTRACTS-001 | Telemetry v1 carries `v`, `seq` (per boot), `boot`, `fw` (SemVer), optional `ts` (RFC 3339) and 1 to 32 snake_case metrics; unknown top-level fields are rejected; an example payload fits 1 KB. | ADR-0004, §6.3 |
| REQ-CONTRACTS-002 | Command v1 carries `v`, a UUID `id`, a `<target>.<verb>` `name`, absolute `params` and an issue `ts`. | ADR-0004 |
| REQ-CONTRACTS-003 | Ack v1 carries the command `id`, a device-side `state` (IN_PROGRESS, SUCCEEDED, FAILED, REJECTED) and `ts`; FAILED and REJECTED need a `reason`. | ADR-0004 |
| REQ-CONTRACTS-004 | Status v1 is `{v, online, ts?}`, published retained; the offline message is the device Last Will. | ADR-0004 |
| REQ-CONTRACTS-005 | The topic tree `org/{orgId}/dev/{deviceId}/{telemetry,status,cmd,cmd/ack}` is described in AsyncAPI 3 and built/parsed by shared helpers that reject wildcards and bad slugs. | ADR-0004 |
| REQ-CONTRACTS-006 | Validators compile the schemas in Ajv strict mode and reject every invalid fixture. | §6.2.5 |
| REQ-CONTRACTS-007 | A released contract version is frozen: any byte change to a v1 file fails the tests until the version is bumped (and an ADR is written if breaking). | ADR-0004 |
