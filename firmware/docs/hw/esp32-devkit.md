# Hardware: Ali's ESP32 board (stage 1)

- Board: ESP32 DevKit, 38 pins, ESP32-WROOM-32 module, micro-USB. USB-serial chip not yet
  confirmed (looks like CP2102; Device Manager will show "Silicon Labs CP210x" or similar).
- Wi-Fi: the ESP32 joins 2.4 GHz networks only.

| Part | ESP32 pin | Power | Channel |
|---|---|---|---|
| DHT11 module, DATA | GPIO4 | 3V3, GND | `temperature` (Cel), `humidity` (%RH) |
| PIR HC-SR501, OUT | GPIO27 | VIN (5 V), GND. Its output is 3.3 V, safe for the ESP32. | `motion` |
| Onboard blue LED | GPIO2 | on the board | `led_on`, `led_brightness` |
| 2-digit 7-segment board (optional) | segments a-g, dp: GPIO13, 14, 16, 17, 18, 19, 21, 22; digits: GPIO23 (left), GPIO25 (right) | VCC, GND | local view only |

Notes
- Pins 0, 2 (only after boot), 5, 12 and 15 are strapping pins; 0, 5, 12 and 15 are left free.
  GPIO34 to 39 are input-only.
- The 7-segment pins are a proposal: confirm the board's labels and whether a segment or digit
  is on at high or low level, then set `BOARD_HAS_DISPLAY` in `ports/esp32/include/board_pins.h`.
- Not used in this demo (kept for later): LDR, IR obstacle sensor, L293D driver and gear motor.
