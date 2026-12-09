# Changelog: firmware

## 0.1.0 (unreleased)
- First firmware for the real ESP32 board (`esp32-demo-node`): DHT11 temperature/humidity,
  PIR motion, onboard LED on/off and brightness, contract v1 over MQTT 5 like the simulator.
  [REQ-FW-001..009]
- Portable layers in `common/` with host unit tests (sanitizers) and a contract check of the
  payloads; ESP32 port in `ports/esp32/` (ESP-IDF 6.1.1 via PlatformIO).
- Channel table generated from the device type (ADR-0013).
- Local 2-digit 7-segment view of temperature and humidity, off until the pins are confirmed.
  [REQ-FW-010]
- Not run on hardware yet (`tests/hil/checklist.md`).
