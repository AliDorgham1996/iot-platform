# Changelog: firmware

## 0.1.0 (unreleased)
- LED: `led_on` is the switch, `led_brightness` the level while on (gamma 2.2); brightness starts at 100 % (device-type default).
- `BOARD_LED_ON_LEVEL` in `board_pins.h` (active-high or active-low LED) and wiring notes for an external LED when the clone has no blue LED on GPIO2; compile-time check that the LED pin is not a display pin.
- Serial log shows each digital input change (`app: motion: true`) and each command ack.
- Own partition table `partitions.csv`: two 1.875 MB app slots (A/B, ready for OTA), app uses
  51 % of a slot. PlatformIO's size check uses the same table.
- First firmware for the real ESP32 board (`esp32-demo-node`): DHT11 temperature/humidity,
  PIR motion, onboard LED on/off and brightness, contract v1 over MQTT 5 like the simulator.
  [REQ-FW-001..009]
- Portable layers in `common/` with host unit tests (sanitizers) and a contract check of the
  payloads; ESP32 port in `ports/esp32/` (ESP-IDF 6.1.1 via PlatformIO).
- Channel table generated from the device type (ADR-0013).
- Local 2-digit 7-segment view of temperature and humidity on Ali's BCD-decoder board (A-D,
  EN1/EN2, DP1), off until the pins are confirmed.
  [REQ-FW-010]
- FreeRTOS layout: `iotp_app` (owns state) and `iotp_sensor` tasks on core 1, one bounded event
  queue, all in `rtos_config.h`; free stack logged every 60 s. [REQ-FW-011]
- Windows build/flash runbook: `docs/runbooks/firmware-esp32.md`.
- Not run on hardware yet (`tests/hil/checklist.md`).
