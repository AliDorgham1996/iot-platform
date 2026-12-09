# Architecture

## Now (demo stage 4)

```
 simulator (th-001) --MQTT 5, QoS 1--> Mosquitto 2.1 (dynsec) --> MQTTX (dev-viewer, read-only)
   ^  telemetry incl. door_open, relay_on, setpoint
   |  cmd/ack, status                       +--$share/ingest--> ingest --batch, RLS--> TimescaleDB
   |                                        |                     +--> sys/dead-letter/ingest   iotp.telemetry
   +---- cmd (expiry 30 s, id) -------------+<--- command :8091 --RLS--> iotp.device_state, iotp.commands
                                            |        ^  acks, status (catch-up on "online")
                                            +--> Node-RED (internal only, no flows yet)

 browser --> dashboard :8090 (interim) --read, iotp_reader + RLS--> TimescaleDB
                   +--on/off (token bound to one org)--> command
```

Tenancy: the org comes from the device credential and registry; every service query sets
`app.current_org`, and row-level security hides other orgs (ADR-0005, ADR-0009). Commands are
checked three times: API token bound to one org, RLS on every write, broker ACLs (ADR-0011).
Which outputs exist and which values are allowed comes from the device type in `device-types/`
(ADR-0012); the command service and the device both check it.

## Next

Phase 2 adds the Fastify API and Keycloak (user tokens with an org claim replace the demo token);
the interim dashboard is then replaced. Shadow topics arrive with contracts 1.1.0; a device type per
device in the registry comes with project-pack import (ADR-0012).

Topic tree and payloads: [`contracts/`](../../contracts/README.md). Decisions: [`adr/`](../adr/README.md).

## Real device (ESP32)

The firmware in `firmware/` speaks contract v1 like the simulator and is one more device to the
platform (`esp-001`, type `esp32-demo-node`). Its channel table is generated from the device
type, so the board and the services read one declaration (ADR-0013).
