# Changelog: device-types

## 0.2.0 (unreleased)
- Optional `default` for analogue outputs (boot value, checked against range and step). `esp32-demo-node`: `led_brightness` starts at 100 %.

## 0.1.1 (unreleased)
- `esp32-demo-node` type for the real ESP32 board: DHT11 temperature/humidity, PIR motion, onboard LED on/off and brightness (0-100 %). [REQ-DT-004]

## 0.1.0
- Channel declaration schema, `sim-th-node` type (temperature, humidity, door, relay, 0 to 10 V setpoint), output value checks.
