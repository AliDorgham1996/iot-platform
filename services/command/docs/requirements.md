# command: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-CMD-001 | Every command has a new UUID, is a contract v1 `command`, and is published QoS 1, not retained, on `org/{org}/dev/{device}/cmd` with MQTT 5 message expiry (default 30 s), response topic `.../cmd/ack` and correlation data = the id. | ADR-0004 |
| REQ-CMD-002 | On/off is explicit: `relay.set {"on": true\|false}`. Requests without a boolean `on` (including any toggle) are refused with 400. | ADR-0004 |
| REQ-CMD-003 | Acks (`cmd/ack`, contract v1) move a command from QUEUED/IN_PROGRESS to SUCCEEDED, FAILED or REJECTED (with reason). Final states never change; an ack can only update a command of the device whose topic it came on. | ADR-0004 |
| REQ-CMD-004 | A command not answered before its expiry becomes TIMED_OUT (reason `expired`) within about a second; a later ack does not change it. | ADR-0004 |
| REQ-CMD-005 | Commands and the desired state are stored in TimescaleDB under RLS through `iotp_command` (NOBYPASSRLS), with the last 10 commands and desired vs reported state readable per device. | ADR-0011 |
| REQ-CMD-006 | The HTTP API needs a bearer token; each token is bound to one org. A request for another org gets 403, an unknown device (or one of another org) 404; nothing is stored or sent. | ADR-0005, ADR-0011 |
| REQ-CMD-007 | Desired vs reported: a user command sets the desired value; when a device announces `online`, the desired value is sent again (`reconcile`), even if an earlier command is still open, so an offline or rebooted device catches up. If publishing fails the command is FAILED but the desired value is kept. | ADR-0004, ADR-0011 |
| REQ-CMD-008 | Configuration only from `IOTP_CMD_*`; secrets have no default and `CHANGE_ME` is refused; the expiry is limited to 5 to 60 s. | §6.2.6 |
| REQ-CMD-009 | Broker identity `svc-command` may only publish `cmd` and subscribe to `cmd/ack` and `status`; it cannot read telemetry. | ADR-0005 |
| REQ-CMD-010 | Outputs come from the device type (ADR-0012): `POST .../outputs/{channel}` `{"value": …}` is accepted only for a declared output, with a value of the declared type, inside its range and on its step (else 400 `bad_type`, `out_of_range` or `off_step`, nothing stored or sent); the command is `<command> {<param>: value}` from the declaration. `.../relay` stays as a shortcut for `relay_on`. | ADR-0012 |
| REQ-CMD-011 | Desired and reported values are kept per output channel; the device view lists every declared output with desired, reported and the declaration (unit, range, step); catch-up re-sends every desired output. | ADR-0004, ADR-0012 |
| REQ-CMD-012 | Each device uses its own device type from the registry (`iotp.devices.device_type`) for output checks, command names, catch-up and the device view (which also lists the type and all its channels). A device whose type is not in the catalogue gets no commands (409 `unknown device type`). | ADR-0012, Ali 2026-12-09 |
| REQ-CMD-013 | An optional second API client `node-red` (`IOTP_CMD_NODERED_TOKEN`, at least 24 characters, different from the dashboard token) is bound to the same org as the dashboard. | ADR-0011, Ali 2026-12-09 |
