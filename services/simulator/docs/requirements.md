# simulator: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-SIM-001 | Publish temperature (`Cel`) and humidity (`%RH`) telemetry for one device on its contract v1 topic, QoS 1, every `IOTP_SIM_INTERVAL_MS` (default 5 s). | Demo 1 |
| REQ-SIM-002 | Readings are plausible: temperature 10 to 40 °C, humidity 20 to 90 %RH, small steps, reproducible for a seed. | Demo 1 |
| REQ-SIM-003 | Every message is validated against contract v1 (and the 1 KB budget) before it is published; `seq` starts at 0 per boot. | ADR-0004 |
| REQ-SIM-004 | Announce `online` retained on connect; Last Will publishes `offline` retained; a clean stop publishes `offline`. | ADR-0004 |
| REQ-SIM-005 | Configuration only via `IOTP_SIM_*` environment variables; the password has no default; bad values stop startup. | §6.2.6, §9 |
