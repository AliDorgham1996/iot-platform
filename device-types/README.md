# device-types

The catalogue of device types (ADR-0012). Each file in `types/` declares the channels of one device
type, so a new input or output is a configuration change, not a code change in the services.

| Kind | Means | Contract v1 |
|---|---|---|
| `analog_in` | measured number (unit, range) | telemetry metric (number) |
| `digital_in` | on/off input (labels) | telemetry metric (boolean) |
| `digital_out` | on/off output | command `<target>.set {param: bool}` + reported metric |
| `analog_out` | number output (unit, range, step) | command `<target>.set {param: number}` + reported metric |

Types: [`types/sim-th-node.json`](types/sim-th-node.json) (the simulator) and
[`types/esp32-demo-node.json`](types/esp32-demo-node.json) (the real ESP32 board, see `firmware/`).
Until devices carry a type in the registry (project pack import, Phase 4), the services use
`sim-th-node`. The firmware compiles its channel table from `esp32-demo-node.json`
(`firmware/tools/gen-device-type.mjs`), so the board and the platform read one declaration.

Public interface: `include/index.ts` (`getDeviceType`, `outputs`, `findOutput`, `checkOutputValue`).
Tests: `make -C device-types test`.
