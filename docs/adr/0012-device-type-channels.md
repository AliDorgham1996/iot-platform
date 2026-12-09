# ADR-0012: Device types declare their channels

- Status: Accepted (format decided; loading it is later work)
- Date: 2026-12-08
- Requirements: REQ-SIM-008, REQ-DASH-007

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
- The device-type JSON Schema goes into contracts as an additive 1.1.0 change, together with the
  shadow schemas. Until then the demo keeps the interim settings and nothing new is enforced.

## Consequences
Digital inputs work now without a contract change. The interim `IOTP_DASH_DIGITAL_INPUTS` list and
the hard-coded `relay.set` are to be replaced by the declaration when the device-type loader lands
(project pack import, Phase 4). Analogue outputs are not implemented yet; when they are, they need
range checks in the command service against the declared range.

## Revisit when
A device needs a channel that is not a single number, boolean or short string (for example a
structured message or a stream), or a protocol adapter cannot map its points to these four kinds.
