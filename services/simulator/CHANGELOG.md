# Changelog: simulator

## 0.4.0 (unreleased)
- Analogue output `setpoint` (0 to 10 V, step 0.1) via `setpoint.set {value}`; outputs and checks come from the device type.

## 0.3.0 (unreleased)
- Digital input `door_open` (door contact): random changes, sent at once on change.

## 0.2.0 (unreleased)
- Simulated relay: acts on `relay.set {"on": bool}`, acks with the same id, reports `relay_on`, refuses toggles and stale commands.

## 0.1.0 (unreleased)
- One simulated temperature/humidity device over MQTT 5 with retained status and Last Will.
- Validates every payload against contract v1 before publishing.
