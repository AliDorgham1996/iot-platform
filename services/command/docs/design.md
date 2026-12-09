# command: design

- **Why a separate service:** the dashboard stays read-only (ADR-0010) and the write path gets its
  own database role (`iotp_command`) and broker identity (`svc-command`), each with only the rights
  it needs. ADR-0011 records the choices below.
- **Desired vs reported.** `iotp.device_state.desired_on` (+ `version`) is what the user asked for.
  "Reported" is the device's own `relay_on` telemetry metric, stored by ingest, so contract v1 stays
  unchanged. Shadow topics (`shadow/desired`, `shadow/reported`) remain planned for contracts 1.1.0.
- **Catch-up.** The service subscribes (plain, not shared, so retained messages arrive) to
  `org/+/dev/+/status`. When a device says `online` and a desired value exists, the value is sent
  again with `source = reconcile`, even if an earlier command is still open (a clean-session device
  never got it). `relay.set` is absolute, so sending it
  twice is harmless; the device also ignores a repeated command id.
- **Life cycle.** `QUEUED` on insert, `IN_PROGRESS/SUCCEEDED/FAILED/REJECTED` from acks,
  `TIMED_OUT` from a sweep every second (`iotp.expire_commands()`, the only cross-org statement,
  a narrow SECURITY DEFINER function without input). Final states never change.
- **Outputs from the device type (ADR-0012):** `setOutput` looks the channel up in
  `@iotp/device-types`, checks the value (type, range, step), and builds `<command> {<param>: value}`.
  Desired values are stored per channel in `iotp.desired_outputs`.
- **Expiry in three places:** the broker drops an undelivered command after 30 s (MQTT 5 message
  expiry), the device refuses commands older than 60 s, and the server times out unanswered ones.
- **Tenancy.** The API token maps to one org; path org must match (403). Device lookup and every
  write run under RLS for that org (404 for anything else). Acks update only commands of the device
  whose topic they came on, and the broker lets a device publish only its own ack topic.
