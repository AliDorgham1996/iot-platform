# Changelog: command

## 0.4.0 (unreleased)
- Optional second API client for Node-RED flows (`IOTP_CMD_NODERED_TOKEN`), same org.

## 0.3.0 (unreleased)
- Each device uses its own device type from the registry (`iotp.devices.device_type`): the ESP32 gets `led.set` and `brightness.set`. A device with an unknown type gets no commands (409). The device view also returns the type and all its channels.

## 0.2.0 (unreleased)
- Generic outputs from the device type: `POST .../outputs/{channel}` with range/step checks; desired value per channel; catch-up for all outputs.

## 0.1.0 (unreleased)
- On/off commands with id and expiry, ack tracking, timeouts, desired state and catch-up on reconnect.
