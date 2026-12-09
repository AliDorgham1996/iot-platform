# command

Sends on/off commands to devices and tracks what happened to them (stage 4).

```
dashboard --POST /api/relay {"on":true}--> command service (token bound to one org)
   --> iotp.device_state.desired_on + iotp.commands (QUEUED)       [RLS, iotp_command]
   --> MQTT 5 org/{org}/dev/{device}/cmd  {v,id,name:"relay.set",params:{on},ts}
        expiry 30 s, response topic .../cmd/ack, correlation data = id
device --> .../cmd/ack {id, state} --> SUCCEEDED / REJECTED (reason) / FAILED
no ack before expiry --> TIMED_OUT          device telemetry relay_on --> "reported"
device announces online --> desired value sent again ("catch-up")
```

API (port 8091, `Authorization: Bearer <IOTP_COMMAND_API_TOKEN>`):

| Method | Path | Result |
|---|---|---|
| POST | `/v1/orgs/{org}/devices/{device}/outputs/{channel}` body `{"value": 6.5}` | 202 `{id, state, channel, value, expiresAt}`; 400 `bad_type` / `out_of_range` / `off_step` |
| POST | `/v1/orgs/{org}/devices/{device}/relay` body `{"on": true}` | shortcut for channel `relay_on` |
| GET | `/v1/orgs/{org}/devices/{device}` | per output: desired, reported; declarations; online; last 10 commands |

Outputs, their commands and allowed values come from the device type ([device-types](../../device-types/README.md), ADR-0012).

Run: part of `make up` / `start-demo.cmd`. Tests: `make -C services/command test`.
Configuration: [config/README.md](config/README.md). Design: [docs/design.md](docs/design.md), ADR-0011.
