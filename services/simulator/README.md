# simulator

A fake temperature/humidity device that follows contract v1. It lets every other part of
the platform be built and tested before Ali's ESP32 takes its place.

- Publishes `org/demo-org/dev/th-001/telemetry` every 5 s (QoS 1) with `temperature` (°C) and `humidity` (%RH).
- Publishes retained `status` `{"v":1,"online":true}`; the MQTT Last Will flips it to `false` if the process dies.
- Checks each payload against the contract before sending; a bug stops at the source.
- Has a digital input, the door contact `door_open` (true = open). It changes now and then (about
  every 30 s) and each change is sent at once, not only with the 5 s readings.
- Has a simulated relay (off after each start): `relay.set {"on": true|false}` on `.../cmd` switches it,
  the answer goes to `.../cmd/ack` with the same id, and every telemetry message carries `relay_on`.
  Toggles, unknown commands, bad params and commands older than 60 s are REJECTED with a reason;
  a repeated id is not run twice.
- Has an analogue output `setpoint` (0 to 10 V, step 0.1, starts at 0 V): `setpoint.set {"value": 6.5}`.
  Outputs and their ranges come from `device-types/types/sim-th-node.json`; the simulator checks them itself.

## Run

In the stack: `make up` starts it. Alone (with a broker on localhost):

```sh
pnpm --filter @iotp/simulator build
IOTP_SIM_MQTT_PASSWORD=... pnpm --filter @iotp/simulator start
```

Configuration: [config/README.md](config/README.md). Tests: `make -C services/simulator test`.
