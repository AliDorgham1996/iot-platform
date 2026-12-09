# device-types: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-DT-001 | A device type is a JSON file that declares its channels: name (= contract v1 metric), kind (`analog_in`, `analog_out`, `digital_in`, `digital_out`), title, unit (SenML), range and step for analogue channels, labels for digital ones, and for outputs the command name and param. The demo type `sim-th-node` declares temperature, humidity, door_open, relay_on and setpoint (0 to 10 V, step 0.1). | ADR-0012 |
| REQ-DT-002 | Declarations are checked when loaded (JSON Schema plus: unique names and commands, min < max, analogue outputs need a range, digital channels have none); a bad file stops the service at startup. | ADR-0012 |
| REQ-DT-003 | Output values are absolute and checked against the declaration: digital = boolean, analogue = finite number inside [min, max] and on the step; anything else is refused with a reason (`bad_type`, `out_of_range`, `off_step`). | ADR-0004, ADR-0012 |
| REQ-DT-004 | The catalogue also holds `esp32-demo-node` for the real ESP32 board: temperature (Cel, 0-50) and humidity (%RH, 20-90) from a DHT11, motion (PIR) as a digital input, `led_on` (`led.set {on}`) and `led_brightness` (`brightness.set {value}`, 0-100 %, step 1, boot default 100) on the LED: `led_on` switches it, `led_brightness` sets its level. The default type stays `sim-th-node`. | ADR-0012, firmware REQ-FW-002 |
| REQ-DT-005 | An analogue output may declare a `default`: its value after a device boot, checked like a command value (inside the range, on the step). Only analogue outputs may have one, and only where that value is harmless on its own (for example a level behind an off switch); digital outputs always start off. | Ali 2026-12-09, fail-safe defaults |
