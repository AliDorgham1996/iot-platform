The command service exposes no code interface. Its interfaces are the HTTP API on port 8091
(see `docs/design.md`), the MQTT topics `org/{org}/dev/{device}/cmd` (out) and `.../cmd/ack`,
`.../status` (in), and the `iotp.device_state` and `iotp.commands` tables.
