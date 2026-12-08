# simulator: design

- DSN-SIM-001: `SensorModel` is a bounded random walk with a slow sine drift, seeded PRNG (mulberry32) so tests are deterministic (REQ-SIM-002).
- DSN-SIM-002: `SimulatedDevice` owns `seq`/`boot` and validates each payload with the shared contract validators before returning it (REQ-SIM-003).
- DSN-SIM-003: `main.ts` is the only MQTT-aware module (ports and adapters): MQTT 5, clean session, client id `<org>.<device>`, Last Will on `status`, reconnect every 2 s (REQ-SIM-001, REQ-SIM-004).
- DSN-SIM-004: While offline the simulator skips readings instead of buffering. A real device buffers a bounded number with `ts`; that behaviour belongs to firmware, not the simulator (YAGNI).
- DSN-SIM-005: Structured JSON logs to stdout, never the password.

## Commands (stage 4)
`SimulatedDevice.handleCommand` is pure: it validates the command against contract v1, answers a
repeated id from a ring of the last 64 results, refuses commands older than 60 s or with another
name than `relay.set`, and returns the ack plus whether the relay changed. `main.ts` subscribes to
`cmd` before announcing `online` (so the catch-up command is not missed), answers on its own
`cmd/ack` topic with the correlation data, and sends telemetry at once after a change.
