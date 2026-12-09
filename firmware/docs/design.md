# firmware: design

## Layers (CLAUDE.md 6.5, design vocabulary only)

```
Application  common/src/device_app.c   commands, outputs, telemetry          (portable)
Services     common/src/cmd_codec.c     contract v1 parse/build (jsmn)        (portable)
             common/src/exec_ring.c     executed command ids                  (portable)
             common/src/iso_time.c      RFC 3339 UTC                          (portable)
             common/src/seg7.c          what the 7-segment board shows        (portable)
             ports/esp32/src/net.c      Wi-Fi, SNTP, MQTT 5                    (ESP32)
HAL / Port   ports/esp32/src/board.c    GPIO, LEDC PWM, DHT11, display         (ESP32)
```

Only `ports/esp32/` includes ESP-IDF headers. `common/` is plain C11 and is unit-tested on the
host with sanitizers (`make -C firmware test`). A second chip gets its own `ports/<mcu>/`.

| ID | Design element |
|---|---|
| DSN-FW-001 | **One app task owns all state.** MQTT and Wi-Fi callbacks copy a command (≤ 1 KB, plus response topic and correlation data) into a 4-slot static queue and return. The app task (100 ms tick, under the task watchdog) drains the queue, polls the PIR, reads the DHT11 every 5 s, publishes, and updates the display. No locks are needed in the app layer. |
| DSN-FW-002 | **Channel table from the device type.** `tools/gen-device-type.mjs` turns `device-types/types/esp32-demo-node.json` into `common/include/device_type_cfg.h` (names, kinds, ranges, steps, commands, params, `CH_IDX_*`). The firmware and the platform read the same declaration (ADR-0012, ADR-0013). |
| DSN-FW-003 | **Command path** = simulator's: parse (strict contract v1: exactly `v,id,name,params,ts`) → executed-id ring → age ≤ 60 s → output for the command name → exactly one param with the declared key → value check → apply → ack. Every refusal is acked REJECTED with a reason, except when no ack is possible (no clock, no valid id). |
| DSN-FW-004 | **Outputs on one LED.** `led_on` and `led_brightness` both drive GPIO2 through LEDC (5 kHz, 10 bit): duty = 100 % when `led_on`, else `led_brightness` %. Both start at off/0 after boot (fail-safe). The platform's catch-up re-sends the wanted values when the board comes online. |
| DSN-FW-005 | **Clock.** SNTP (`pool.ntp.org`, set in `site_config.h`). The clock counts as set once it is after 2023-11-14. Before that, telemetry goes without `ts` (server time is used) and commands are not acked. |
| DSN-FW-006 | **Memory.** No heap use in our code: static buffers for telemetry (1 KB), ack (256 B), the queue (4 × ~1.2 KB) and the app task stack (6 KB, static). jsmn parses into 64 tokens on the stack. ESP-IDF's Wi-Fi, lwIP and esp-mqtt allocate internally at start and on reconnect (deviation D-002). |
| DSN-FW-007 | **Identity and secrets.** Device id `esp-001` in org `demo-org`; broker login = device id + its own password (dynamic security, ADR-0005). Wi-Fi and broker passwords are in `ports/esp32/include/site_config.h`, which is git-ignored; the build stops with a clear message if it is missing. They end up in the flash image (plain), which is acceptable on a laptop demo only; provisioning into encrypted NVS comes with hardening (CLAUDE.md item 6). |
| DSN-FW-008 | **7-segment board.** `seg7_render()` decides the two digit patterns (portable, tested); `display.c` multiplexes them from a 2.5 ms `esp_timer` (200 Hz per pair). Built only when `BOARD_HAS_DISPLAY` is 1, after Ali confirms the board's pins and active levels. |

## Not in stage 1 (next steps)

1. **Platform onboarding for `esp-001`** (config only, no core change): broker identity and ACL in
   `infra/mosquitto/provision.sh`, a device row in the dev seed, `IOTP_ESP_MQTT_PASSWORD` in
   `.env.example`, and an opt-in LAN listener on the broker so the board can reach the laptop
   (today the broker listens on 127.0.0.1 only; opening it needs a Windows firewall rule, which
   is a system change Ali approves first).
2. **Dashboard by device type**: the interim dashboard draws the simulator's cards by name; it
   should draw cards from the device type so `esp-001` shows motion and the LED controls.
3. **Bounded offline buffer** for telemetry with `ts` (today a reading taken while offline is
   dropped).
4. **Thresholds with a keypad (Ali's idea, later).** A keypad sets temperature and humidity
   thresholds on the device; a local rule in the app layer (for example: LED on above the
   temperature threshold) runs without the cloud. The thresholds would be new `analog_out`
   channels in the device type (`temp_threshold`, `hum_threshold`, set by keypad or command,
   reported in telemetry), so the platform sees and can set them with no core change. The rule
   lives in `common/` next to `device_app.c` and is unit-tested like the rest.
5. Hardening (CLAUDE.md item 6): TLS with per-device certificates, Secure Boot v2, flash
   encryption, A/B OTA with rollback. Ask Ali before burning eFuses.
