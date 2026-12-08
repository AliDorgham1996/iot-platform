# ingest

Moves telemetry from the broker into TimescaleDB.

```
org/{org}/dev/{device}/telemetry --(shared subscription)--> decode + validate (contract v1)
   --> device registered under that org? --> batch (200 rows / 200 ms) --> iotp.telemetry (RLS)
   bad message --> sys/dead-letter/ingest  {"topic", "reason", "detail"}
```

Reasons: `bad_topic`, `too_large`, `bad_json`, `schema`, `ts_in_future`, `unknown_device`.
Watch them in MQTTX by subscribing to `sys/dead-letter/#` with the `dev-viewer` login.

Run: part of `make up` / `start-demo.cmd`. Tests: `make -C services/ingest test`.
Configuration: [config/README.md](config/README.md). Design: [docs/design.md](docs/design.md).
