# dashboard: requirements

| ID | Requirement | Source |
|---|---|---|
| REQ-DASH-001 | Show the latest temperature and humidity and a chart of the last 15 min to 24 h for a chosen device, from TimescaleDB. | Stage 3 |
| REQ-DASH-002 | New readings appear on the chart without reloading (Server-Sent Events, about 1 s). | Stage 3 |
| REQ-DASH-003 | Validate every query parameter; send a strict Content-Security-Policy; answer only GET. | §6.2.5, OWASP ASVS |
| REQ-DASH-004 | Read through `iotp_reader` with RLS for one configured org; bound to localhost; never tenant-facing. | ADR-0010 |
