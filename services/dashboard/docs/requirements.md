# dashboard: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-DASH-001 | Show the latest temperature and humidity and a chart of the last 15 min to 24 h for a chosen device, from TimescaleDB. | Stage 3 |
| REQ-DASH-002 | New readings appear on the chart without reloading (Server-Sent Events, about 1 s). | Stage 3 |
| REQ-DASH-003 | Validate every query parameter; send a strict Content-Security-Policy; answer only GET, except the relay POST of REQ-DASH-005. | §6.2.5, OWASP ASVS |
| REQ-DASH-004 | Read through `iotp_reader` with RLS for one configured org; bound to localhost; never tenant-facing. | ADR-0010 |
| REQ-DASH-005 | An on/off control per device sends explicit `on`/`off` through the command service with the dashboard's org-bound token, and shows online status, wanted vs reported state and the last 10 commands with their result (done, rejected with reason, no answer/expired). | Stage 4 |
| REQ-DASH-006 | The relay POST accepts only same-origin JSON (`Origin`/`Sec-Fetch-Site` checked) and exactly `{"on": true\|false}`. | OWASP ASVS, ADR-0004 |
| REQ-DASH-007 | Show each digital input (boolean metrics listed in `IOTP_DASH_DIGITAL_INPUTS`, default `door_open`) with its current state and the time of its last change, and a table of the last 20 changes in 24 h, refreshed every second. | Ali, 2026-12-08 |
| REQ-DASH-008 | An analogue output card (slider with the declared range and step, a Set button) sends `{"value": n}` through the command service and shows wanted vs reported value and the refusal reason; the relay and commands table use the device-type declaration to show units. Same-origin JSON only. | ADR-0012 |
