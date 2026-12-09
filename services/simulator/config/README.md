# simulator configuration

Environment variables only (no files). Defaults are safe for the local stack.

| Variable | Default | Meaning |
|---|---|---|
| `IOTP_SIM_MQTT_URL` | `mqtt://localhost:1883` | Broker URL (`mqtt://mosquitto:1883` inside Compose) |
| `IOTP_SIM_MQTT_USERNAME` | value of `IOTP_SIM_DEVICE_ID` | Broker login (one identity per device) |
| `IOTP_SIM_MQTT_PASSWORD` | none, required | Broker password, from `.env` |
| `IOTP_SIM_ORG_ID` | `demo-org` | Tenant slug used in the topic |
| `IOTP_SIM_DEVICE_ID` | `th-001` | Device slug used in the topic |
| `IOTP_SIM_INTERVAL_MS` | `5000` | Publish period, 100 to 3 600 000 ms |
| `IOTP_SIM_BOOT` | `1` | Boot counter reported in telemetry |
| `IOTP_SIM_FW` | `0.1.0` | Firmware version reported in telemetry |
| `IOTP_SIM_SEED` | time based | Random seed, set it for repeatable runs |
| `IOTP_SIM_DOOR_MEAN_S` | `30` | Mean time between door contact changes, 2 to 86 400 s |
| `IOTP_SIM_INPUT_CHECK_MS` | `1000` | How often digital inputs are sampled, 100 to 60 000 ms; a change is sent at once |
