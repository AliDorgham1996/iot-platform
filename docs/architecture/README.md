# Architecture

## Now (Phase 0 + demo stages 1 and 2)

```
 simulator (th-001) --MQTT 5, QoS 1--> Mosquitto 2.1 (dynsec) --> MQTTX (dev-viewer, read-only)
                                            |
                                            +--> Node-RED (internal only, no flows yet)

 TimescaleDB 2.32 / PostgreSQL 17 (running, empty until the ingest service, Phase 1)
```

## Next

Phase 1 adds the TypeScript **ingest** service: subscribe → validate with `@iotp/contracts` →
batch insert into a hypertable with row-level security → live fan-out. Phase 2 adds the API
and Keycloak.

Topic tree and payloads: [`contracts/`](../../contracts/README.md). Decisions: [`adr/`](../adr/README.md).
