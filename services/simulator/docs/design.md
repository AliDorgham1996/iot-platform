# simulator: design

- DSN-SIM-001: `SensorModel` is a bounded random walk with a slow sine drift, seeded PRNG (mulberry32) so tests are deterministic (REQ-SIM-002).
- DSN-SIM-002: `SimulatedDevice` owns `seq`/`boot` and validates each payload with the shared contract validators before returning it (REQ-SIM-003).
- DSN-SIM-003: `main.ts` is the only MQTT-aware module (ports and adapters): MQTT 5, clean session, client id `<org>.<device>`, Last Will on `status`, reconnect every 2 s (REQ-SIM-001, REQ-SIM-004).
- DSN-SIM-004: While offline the simulator skips readings instead of buffering. A real device buffers a bounded number with `ts`; that behaviour belongs to firmware, not the simulator (YAGNI).
- DSN-SIM-005: Structured JSON logs to stdout, never the password.
