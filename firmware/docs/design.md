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
| DSN-FW-001 | **FreeRTOS tasks (ports/esp32/include/rtos_config.h).** Core 0 runs ESP-IDF's tasks (Wi-Fi, lwIP, esp-mqtt, event loop, esp_timer). Core 1 runs ours: `iotp_app` (prio 5, 6 KB) is the only owner of device state and waits on one bounded event queue (8 × `app_event_t`); `iotp_sensor` (prio 4, 3 KB) polls the PIR every 50 ms and reads the DHT11 every 5 s, posting samples. The MQTT callbacks post "connected" and "command" events and return at once (never block). Display multiplexing is a 2.5 ms esp_timer callback. No shared variables, no locks; tasks, queue and stacks are static; both tasks are under the task watchdog; free stack is logged every 60 s. |
| DSN-FW-002 | **Channel table from the device type.** `tools/gen-device-type.mjs` turns `device-types/types/esp32-demo-node.json` into `common/include/device_type_cfg.h` (names, kinds, ranges, steps, commands, params, `CH_IDX_*`). The firmware and the platform read the same declaration (ADR-0012, ADR-0013). |
| DSN-FW-003 | **Command path** = simulator's: parse (strict contract v1: exactly `v,id,name,params,ts`) → executed-id ring → age ≤ 60 s → output for the command name → exactly one param with the declared key → value check → apply → ack. Every refusal is acked REJECTED with a reason, except when no ack is possible (no clock, no valid id). |
| DSN-FW-004 | **Outputs on one LED.** `led_on` and `led_brightness` both drive GPIO2 through LEDC (5 kHz, 10 bit): duty = 0 when `led_on` is false, else (`led_brightness`/100)^2.2 of full scale (gamma, so equal slider steps look equal; at least 1 step above 0 %). `led_on` starts off (fail-safe); `led_brightness` starts at its declared default of 100 %, harmless behind the off switch, so Turn on alone gives full light. The platform's catch-up re-sends the wanted values when the board comes online. |
| DSN-FW-005 | **Clock.** SNTP (`pool.ntp.org`, set in `site_config.h`). The clock counts as set once it is after 2023-11-14. Before that, telemetry goes without `ts` (server time is used) and commands are not acked. |
| DSN-FW-006 | **Memory.** No heap use in our code: static buffers for telemetry (1 KB), ack (256 B), the event queue (8 × ~1.2 KB) and both task stacks (6 KB + 3 KB). jsmn parses into 64 tokens on the stack. ESP-IDF's Wi-Fi, lwIP and esp-mqtt allocate internally at start and on reconnect (deviation D-002). |
| DSN-FW-007 | **Identity and secrets.** Device id `esp-001` in org `demo-org`; broker login = device id + its own password (dynamic security, ADR-0005). Wi-Fi and broker passwords are in `ports/esp32/include/site_config.h`, which is git-ignored; the build stops with a clear message if it is missing. They end up in the flash image (plain), which is acceptable on a laptop demo only; provisioning into encrypted NVS comes with hardening (CLAUDE.md item 6). |
| DSN-FW-008 | **7-segment board (BCD decoder).** `seg7_render()` decides the frame: per digit on/off and BCD code, plus the decimal point (portable, tested). `display.c` multiplexes it from a 2.5 ms `esp_timer`: switch the shown digit off, put the other digit's BCD code on A-D (and DP1 only while its own digit is on), switch that digit on. The frame is passed as one 16-bit value, so the timer never sees half an update. Pins and active levels are in `board_pins.h`; built only when `BOARD_HAS_DISPLAY` is 1. |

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
