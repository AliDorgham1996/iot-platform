# ADR-0013: ESP32 firmware structure and configuration

- Status: Accepted
- Date: 2026-12-09
- Requirements: REQ-FW-001, REQ-FW-002, REQ-FW-009, REQ-DT-004

## Context
Ali's real ESP32 board replaces a simulated device in Demo 1 with no core change. The firmware
must follow the layering and coding rules of ADR-0006, stay portable to other MCUs (CLAUDE.md
section 1), and must not drift from the channels the platform knows (ADR-0012). The repo is
public, so Wi-Fi and broker passwords cannot be in git. ESP-IDF 6 moved esp-mqtt to the
component registry.

## Decision
- Firmware lives in this repo as one component, `firmware/` (ADR-0002): portable C11 in
  `common/` (app, contract codec, checks, time; unit-tested on the host) and all chip code in
  `ports/esp32/` (ESP-IDF 6.1.1 through PlatformIO `espressif32@9.0.0`, esp-mqtt 1.1.0 pinned).
- The board is a device type, `device-types/types/esp32-demo-node.json`. A generator writes the
  C channel table from it; the header is committed and a check fails the tests on drift.
- The device behaves like the simulator (same commands, acks, reasons, fail-safe start), and
  checks every output value itself.
- Site settings with passwords go in a git-ignored `site_config.h` copied from an example file.
  This is for the laptop demo only; provisioning into encrypted NVS comes with hardening.
- JSON is handled with jsmn (MIT, no allocation) and a bounded writer, not cJSON (which
  allocates and also left the ESP-IDF core in v6).

## Consequences
The platform sees the board as one more device of a declared type. Adding a channel means
editing the JSON, regenerating, and wiring the pin in the port. The passwords sit in the flash
image in plain text until hardening (CLAUDE.md item 6). The board still needs platform
onboarding (broker login, device row, a LAN listener) as configuration.

## Revisit when
A second MCU port is added, a device needs channels at run time instead of build time, or the
board leaves Ali's desk (then TLS, per-device certificates and NVS provisioning first).
