# simulator: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-SIM-001 | Publish temperature (`Cel`) and humidity (`%RH`) telemetry for one device on its contract v1 topic, QoS 1, every `IOTP_SIM_INTERVAL_MS` (default 5 s). | Demo 1 |
| REQ-SIM-002 | Readings are plausible: temperature 10 to 40 °C, humidity 20 to 90 %RH, small steps, reproducible for a seed. | Demo 1 |
| REQ-SIM-003 | Every message is validated against contract v1 (and the 1 KB budget) before it is published; `seq` starts at 0 per boot. | ADR-0004 |
| REQ-SIM-004 | Announce `online` retained on connect; Last Will publishes `offline` retained; a clean stop publishes `offline`. | ADR-0004 |
| REQ-SIM-005 | Configuration only via `IOTP_SIM_*` environment variables; the password has no default; bad values stop startup. | §6.2.6, §9 |
| REQ-SIM-006 | Subscribe to its own `cmd` topic; `relay.set {"on": bool}` sets the simulated relay; reply on its own `cmd/ack` with the same id (and correlation data); report `relay_on` in every telemetry message and send one at once after a change. The relay starts off after each boot. | ADR-0004, Stage 4 |
| REQ-SIM-007 | Never run a command id twice (ring of the last 64 ids, same ack again); refuse with REJECTED and a reason: unknown command (`unknown_command`, e.g. a toggle), wrong params (`bad_params`), older than 60 s (`expired`), schema errors (`invalid_command`). | ADR-0004 |
| REQ-SIM-008 | Simulate one digital input, the door contact `door_open` (boolean metric, contract v1): it changes at random times (mean `IOTP_SIM_DOOR_MEAN_S`, default 30 s), is sampled every `IOTP_SIM_INPUT_CHECK_MS` (default 1 s), is carried in every telemetry message, and a change is published at once instead of waiting for the next interval. | Ali, 2026-12-08 |
| REQ-SIM-009 | Outputs come from the device type: the simulator accepts `relay.set {on}` and `setpoint.set {value}` (0 to 10 V, step 0.1), checks the value itself and REJECTS `out_of_range`, `off_step` or `bad_params`; every telemetry message reports `relay_on` and `setpoint`; outputs start at off / 0 V after each boot. | ADR-0006, ADR-0012 |
