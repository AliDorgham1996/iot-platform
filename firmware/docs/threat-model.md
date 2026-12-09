# firmware: threat model (STRIDE, stage 1)

Scope: the ESP32 board on Ali's home Wi-Fi talking to the demo broker on his laptop. Not for
safety-critical control (ADR-0006): the cloud monitors and requests, the device decides.

| Threat | Example | Mitigation now | Later |
|---|---|---|---|
| Spoofing | Another client publishes as `esp-001` | Broker login per device; ACL lets it publish only its own telemetry/status/ack and read only its own `cmd` (ADR-0005) | Per-device X.509 + mTLS |
| Tampering | Forged or replayed command | Commands only from `svc-command` (ACL); strict contract parse; executed-id ring; commands older than 60 s refused; device checks every value against the declared range | TLS on the LAN |
| Tampering | Bad value drives the output out of range | Device-side range and step check (never trusts the cloud), fail-safe start | – |
| Repudiation | "Who switched the LED?" | Every command has an id; acks carry it; the command service keeps the history | – |
| Information disclosure | Wi-Fi/broker passwords leak via git | `site_config.h` is git-ignored; gitleaks in `make secrets`; repo is public | Encrypted NVS + flash encryption |
| Information disclosure | Sniffing MQTT on the LAN | Accepted for the laptop demo (plain MQTT on the home network) | TLS everywhere before any board leaves the desk |
| Denial of service | Command flood or huge message | Bounded 4-slot queue (excess dropped, it expires on the server); messages > 1 KB or fragmented ignored; broker `max_packet_size` 16 KB | Broker rate limits |
| Denial of service | Hang in a driver | Task watchdog (10 s, panic + reset), brown-out reset | – |
| Elevation of privilege | Buffer overflow in the parser | jsmn with a fixed token array; all writes bounded; host tests run with ASan/UBSan; clang-tidy CERT/bugprone checks | Fuzzing the codec (CLAUDE.md 7.4) |
