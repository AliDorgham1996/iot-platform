# firmware: requirements

Firmware for Ali's real ESP32 board (`esp32-demo-node`). It speaks device contract v1 exactly
like the simulator, so the platform needs no core change (CLAUDE.md section 1, Demo 1).

| ID | Requirement | Source |
|---|---|---|
| REQ-FW-001 | All device behaviour (command handling, telemetry, status) lives in the portable layers in `common/` and is independent of the chip; the ESP32 port only does I/O, networking and timing. It behaves like the simulator: absolute `<output>.set` commands only, one ack per command, a changed output is reported at once. | CLAUDE.md 6.5, ADR-0006 |
| REQ-FW-002 | The channel table is generated from `device-types/types/esp32-demo-node.json` (temperature, humidity, motion, led_on, led_brightness); the generated header is committed and a check fails the tests when it drifts from the JSON. | ADR-0012 |
| REQ-FW-003 | The device checks every output value itself, with the catalogue's rules: digital = boolean, analogue = finite number inside [min, max] and on the step. A refused command is acked REJECTED with `bad_params`, `out_of_range` or `off_step`, and the output does not change. | ADR-0004, ADR-0006, ADR-0012 |
| REQ-FW-004 | Timestamps are RFC 3339 UTC from SNTP. Until the clock is set the device sends telemetry without `ts`, and does not run or acknowledge commands (they expire on the server). | ADR-0004 |
| REQ-FW-005 | The device remembers the last 32 executed command ids with their result: a redelivered command gets the same ack and never runs twice. Commands older than 60 s (by their `ts`) are REJECTED `expired`; commands that break contract v1 but carry a valid id are REJECTED `invalid_command`; anything without a usable id is dropped. | ADR-0004 |
| REQ-FW-006 | Telemetry, ack and status payloads follow contract v1 and fit in 1 KB; all buffers are fixed size, and a payload that does not fit is not sent. A contract test checks the payloads built by the firmware code against the v1 schemas. | ADR-0004, CLAUDE.md 6.3 |
| REQ-FW-007 | Fail-safe start: after every boot each output is off (digital) or at its minimum (analogue) until the platform re-sends the wanted value. | CLAUDE.md 6.5, ADR-0006 |
| REQ-FW-008 | Board I/O on the ESP32 DevKit: DHT11 on GPIO4 (temperature, humidity; a failed read leaves both out), PIR on GPIO27 (motion, published at once on a change), onboard LED on GPIO2 driven by PWM (`led_on` = full on, else `led_brightness` %). No strapping pins are used. | docs/hw/esp32-devkit.md |
| REQ-FW-009 | Connectivity: Wi-Fi (WPA2 or better, never an open network), MQTT 5 with username = device id and client id `<org>.<device>`, retained `online:false` Last Will, subscribe to its own `cmd` before publishing `online:true`, acks on its own `cmd/ack` topic with the command's correlation data. Callbacks only copy into a bounded queue; one app task does the work, under the task watchdog. Wi-Fi and broker passwords live only in the git-ignored `site_config.h`. | ADR-0004, ADR-0005, CLAUDE.md 6.3 |
| REQ-FW-010 | A 2-digit 7-segment board shows the DHT11 values locally: temperature for 3 s, then humidity (right decimal point lit) for 3 s; `--` when there is no reading or it does not fit (-9 to 99). It is a local view only, not a platform channel, and stays off until the board's pins are confirmed. | Ali, 2026-12-09 |
