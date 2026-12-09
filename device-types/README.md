# device-types

The catalogue of device types (ADR-0012). Each file in `types/` declares the channels of one device
type, so a new input or output is a configuration change, not a code change in the services.

| Kind | Means | Contract v1 |
|---|---|---|
| `analog_in` | measured number (unit, range) | telemetry metric (number) |
| `digital_in` | on/off input (labels) | telemetry metric (boolean) |
| `digital_out` | on/off output | command `<target>.set {param: bool}` + reported metric |
| `analog_out` | number output (unit, range, step) | command `<target>.set {param: number}` + reported metric |

Demo type: [`types/sim-th-node.json`](types/sim-th-node.json). Until devices carry a type in the
registry (project pack import, Phase 4), every device uses `sim-th-node`.

Public interface: `include/index.ts` (`getDeviceType`, `outputs`, `findOutput`, `checkOutputValue`).
Tests: `make -C device-types test`.
