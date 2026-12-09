# Hardware-in-the-loop checklist (manual)

Run on the real board after flashing. Not run yet: the board is not wired (2026-12-09).
Record the date, firmware version and result of each run in the table at the end.

| Test | Steps | Expected |
|---|---|---|
| TST-FW-HIL-001 | Power the board with nothing connected to the platform. Watch the onboard LED. | LED stays off after boot (fail-safe). [test REQ-FW-007] |
| TST-FW-HIL-002 | Breathe on the DHT11; wave a hand in front of the PIR. | Serial log and dashboard show temperature/humidity changing every 5 s; `motion` changes within 0.5 s of movement. Unplug the DHT11: both values disappear, nothing crashes. [test REQ-FW-008] |
| TST-FW-HIL-003 | Send `led.set {on:true}`, then `brightness.set {value:30}` with the LED off, then `{value:150}`. | LED full on; then dim; the 150 is REJECTED `out_of_range` and the LED keeps its level. [test REQ-FW-008] |
| TST-FW-HIL-004 | Restart the broker (stop-demo, start-demo) while the board runs. Then power-cycle the board. | Board reconnects by itself, shows online, gets the last wanted LED values back (catch-up). Pulling power shows it offline (Last Will). Serial log shows no watchdog reset. [test REQ-FW-009] |
| TST-FW-HIL-005 | Set a wrong broker password in `site_config.h`. | Board keeps retrying, never publishes; broker log shows "not authorised". [test REQ-FW-009] |
| TST-FW-HIL-007 | Let the board run 10 minutes with the dashboard sending a command every few seconds. | Serial log shows "free stack" every 60 s with at least 25 % free for `iotp_app` and `iotp_sensor`; no watchdog reset; no "event queue full". [test REQ-FW-011] |
| TST-FW-HIL-006 | With the display wired and enabled. | Shows e.g. `23` for 3 s then `41` with the decimal point for 3 s; ` 7` (tens blank) below 10; dark with the DHT11 unplugged; no visible flicker or ghost digits. [test REQ-FW-010] |

| Date | Firmware | Tester | Result |
|---|---|---|---|
