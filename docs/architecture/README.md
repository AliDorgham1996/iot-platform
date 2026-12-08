# Architecture

## Now (demo stage 3)

```
 simulator (th-001) --MQTT 5, QoS 1--> Mosquitto 2.1 (dynsec) --> MQTTX (dev-viewer, read-only)
                                            |
                                            +--$share/ingest--> ingest --batch, RLS--> TimescaleDB
                                            |                     |                   iotp.telemetry
                                            |                     +--> sys/dead-letter/ingest
                                            +--> Node-RED (internal only, no flows yet)

 browser --> dashboard :8090 (interim, iotp_reader + RLS, SSE live) --> TimescaleDB
```

Tenancy: the org comes from the device credential and registry; every service query sets
`app.current_org`, and row-level security hides other orgs (ADR-0005, ADR-0009).

## Next

Stage 4: the safe on/off command (MQTT 5 expiry + correlation, command state machine, device
shadow). Phase 2 adds the Fastify API and Keycloak; the interim dashboard is then replaced.

Topic tree and payloads: [`contracts/`](../../contracts/README.md). Decisions: [`adr/`](../adr/README.md).
