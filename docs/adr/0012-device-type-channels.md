# ADR-0012: Device types declare their channels

- Status: Accepted (implemented in `device-types/`; each device names its type in `iotp.devices.device_type`, migration 0004)
- Date: 2026-12-08
- Requirements: REQ-SIM-008, REQ-DASH-007, REQ-DT-001..003, REQ-CMD-010..011, REQ-SIM-009, REQ-DASH-008, REQ-DB-008

## Context
The demo device now has analogue inputs (temperature, humidity), a digital input (door contact,
`door_open`) and a digital output (relay, `relay.set`). Analogue outputs (for example a 0 to 10 V
setpoint) and other message types will follow. Contract v1 already carries any metric as a
number, boolean or short string, and any command as `<target>.<verb>` with absolute params
(ADR-0004), so the wire format does not need to change for new channels. What is missing is a
place that says which channels a device has and what they mean. Without it, every new channel
needs code changes in the dashboard and services (today the dashboard has `door_open` as an
interim setting, `IOTP_DASH_DIGITAL_INPUTS`).

## Decision
- A **device type** is configuration, not code. It declares its channels:

  ```yaml
  # device type "sim-th-node" (example; the first real file comes with the device-type loader)
  channels:
    - { name: temperature, kind: analog_in,  unit: Cel, range: [10, 40] }
    - { name: humidity,    kind: analog_in,  unit: "%RH", range: [20, 90] }
    - { name: door_open,   kind: digital_in, labels: { true: Open, false: Closed } }
    - { name: relay_on,    kind: digital_out, command: relay.set, param: on }
    # later: { name: setpoint, kind: analog_out, unit: V, range: [0, 10], command: setpoint.set, param: value }
  ```

- **Kinds:** `analog_in` (number metric), `analog_out` (number, set by command, reported as metric),
  `digital_in` (boolean metric), `digital_out` (boolean, set by command, reported as metric).
  Units are SenML symbols (ADR-0004). Names are contract v1 metric names.
- **Mapping to contract v1:** inputs are telemetry metrics; outputs are an absolute command
  `<target>.set` plus the reported metric. A digital input is sent at once when it changes, and
  also in every periodic message, so a missed event heals at the next interval.
- **Generic code reads the declaration:** ingest already stores any metric (`value_num`,
  `value_bool`, `value_text`); the dashboard picks cards, labels and charts by kind; the command
  service checks a command against the declared output (name, type, range). Adding a channel or a
  device type then needs no core edits.
- **Where it lives (update, analogue outputs):** a separate component `device-types/` with its own
  schema (`urn:iotp:device-type:v0`) and one file per type in `types/`. It is not part of the
  frozen device contract: it changes the meaning of channels, not the wire format. The command
  service and the simulator check every output value against it (type, range, step); the
  dashboard draws the slider from it. Each device row names its type (`iotp.devices.device_type`, default `sim-th-node`).
- **Desired values per channel** in `iotp.desired_outputs` (migration 0003), replacing the
  relay-only `iotp.device_state`.

## Consequences
Digital inputs and the 0 to 10 V analogue output work without a contract change. A new output on
this device type is a line in `types/sim-th-node.json` plus device firmware; no service code
changes. Done since: a type per device in the registry (`device_type`, set by the dev seed; project pack
import sets it in Phase 4), and the dashboard draws every card from the declaration.

## Revisit when
A device needs a channel that is not a single number, boolean or short string (for example a
structured message or a stream), or a protocol adapter cannot map its points to these four kinds.
