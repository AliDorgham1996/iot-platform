# ingest configuration (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `IOTP_INGEST_MQTT_URL` | `mqtt://localhost:1883` | Broker |
| `IOTP_INGEST_MQTT_USERNAME` | `svc-ingest` | Broker login |
| `IOTP_INGEST_MQTT_PASSWORD` | required | From `.env` |
| `IOTP_INGEST_DB_HOST` / `_PORT` / `_NAME` / `_USER` | `localhost` / `5432` / `iotp` / `iotp_ingest` | Database |
| `IOTP_INGEST_DB_PASSWORD` | required | `IOTP_DB_INGEST_PASSWORD` from `.env` |
| `IOTP_INGEST_BATCH_SIZE` | `200` | Rows per insert |
| `IOTP_INGEST_FLUSH_MS` | `200` | Max wait before an insert |
| `IOTP_INGEST_MAX_BUFFERED` | `20000` | Buffer bound; oldest telemetry dropped beyond it |
| `IOTP_INGEST_MAX_CLOCK_SKEW_MS` | `300000` | Reject `ts` further in the future |
