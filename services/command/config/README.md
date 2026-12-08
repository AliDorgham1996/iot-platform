# command configuration (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `IOTP_CMD_MQTT_URL` | `mqtt://localhost:1883` | Broker |
| `IOTP_CMD_MQTT_USERNAME` | `svc-command` | Broker login |
| `IOTP_CMD_MQTT_PASSWORD` | required | `IOTP_COMMAND_MQTT_PASSWORD` from `.env` |
| `IOTP_CMD_DB_HOST` / `_PORT` / `_NAME` / `_USER` | `localhost` / `5432` / `iotp` / `iotp_command` | Database |
| `IOTP_CMD_DB_PASSWORD` | required | `IOTP_DB_COMMAND_PASSWORD` from `.env` |
| `IOTP_CMD_DASH_TOKEN` | required, 24+ chars | `IOTP_COMMAND_API_TOKEN` from `.env`; the dashboard's token |
| `IOTP_CMD_DASH_ORG_ID` | `demo-org` | The only org that token may command |
| `IOTP_CMD_PORT` | `8091` | HTTP API |
| `IOTP_CMD_TTL_SECONDS` | `30` | Command expiry, 5 to 60 |
| `IOTP_CMD_SWEEP_MS` | `1000` | How often expired commands are marked TIMED_OUT |
