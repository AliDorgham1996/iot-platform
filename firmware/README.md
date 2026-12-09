# firmware

Firmware for the real ESP32 board. It speaks device contract v1 exactly like the simulator, so
the platform treats it as one more device (`esp-001`, type `esp32-demo-node`).

| Channel | Kind | Hardware |
|---|---|---|
| `temperature`, `humidity` | analogue in | DHT11 on GPIO4 |
| `motion` | digital in | PIR HC-SR501 on GPIO27 |
| `led_on` (`led.set {on}`) | digital out | onboard LED, GPIO2 (full on) |
| `led_brightness` (`brightness.set {value}`, 0-100 %) | analogue out | onboard LED, PWM (when `led_on` is off) |

Optional: a 2-digit 7-segment board (BCD decoder) shows temperature and humidity in turn (local only).
Wiring: [docs/hw/esp32-devkit.md](docs/hw/esp32-devkit.md). Design: [docs/design.md](docs/design.md).

## Layout

```
common/           portable C11: app, contract codec, checks, time (no ESP-IDF headers)
  include/device_type_cfg.h   GENERATED from the device type (make gen)
  third_party/jsmn/           JSON tokeniser (MIT, no allocation)
ports/esp32/      the only chip-specific code: FreeRTOS tasks (app, sensor), Wi-Fi, SNTP, MQTT 5,
                  GPIO, PWM, DHT11, display
tests/unit/       host tests of common/ (gcc/clang, sanitizers)
tests/contract/   checks the firmware's payloads against contracts/ v1
tests/hil/        manual checklist on the real board
tools/            gen-device-type.mjs
```

## Test without a board

```
make -C firmware test    # host unit tests + contract check (needs a C compiler and Node)
make -C firmware lint    # clang-tidy CERT/bugprone, cppcheck MISRA if installed
```

## Build and flash (Windows, PlatformIO in VS Code)

Step by step, with the COM port, driver and troubleshooting:
[docs/runbooks/firmware-esp32.md](../docs/runbooks/firmware-esp32.md). In short: copy
`ports/esp32/include/site_config.example.h` to `site_config.h` and fill in your Wi-Fi, open this
folder in PlatformIO, then `pio run` (build), `pio run -t upload` (flash),
`pio device monitor` (serial log).

Pins: `ports/esp32/include/board_pins.h`. Tasks, priorities, stacks and periods:
`ports/esp32/include/rtos_config.h`.

The platform side for the board (broker login, device row, LAN listener, dashboard cards for
this device type) is the next step; see "Not in stage 1" in [docs/design.md](docs/design.md).
