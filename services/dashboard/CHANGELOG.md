# Changelog: dashboard

## 0.5.0 (unreleased)
- Cards, chart series, digital inputs and output controls are drawn from the selected device's own type, so the ESP32 shows its LED, LED brightness and motion. `IOTP_DASH_DIGITAL_INPUTS` is gone.

## 0.4.0 (unreleased)
- Setpoint card: slider with the declared range and step, wanted vs reported value; units in the commands table.

## 0.3.0 (unreleased)
- Door card (digital input) with the time of the last change, and a table of recent changes.

## 0.2.0 (unreleased)
- Relay card: turn on/off through the command service, wanted vs reported state, last 10 commands with results.

## 0.1.0 (unreleased)
- Interim live chart of temperature and humidity (ADR-0010).
