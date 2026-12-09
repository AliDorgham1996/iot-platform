# Hardware: Ali's ESP32 board (stage 1)

- Board: ESP32 DevKit, 38 pins, ESP32-WROOM-32 module, micro-USB. USB-serial chip not yet
  confirmed (looks like CP2102; Device Manager will show "Silicon Labs CP210x" or similar).
- Wi-Fi: the ESP32 joins 2.4 GHz networks only.

| Part | ESP32 pin | Power | Channel |
|---|---|---|---|
| DHT11 module, DATA | GPIO4 | 3V3, GND | `temperature` (Cel), `humidity` (%RH) |
| PIR HC-SR501, OUT | GPIO27 | VIN (5 V), GND. Its output is 3.3 V, safe for the ESP32. | `motion` |
| Onboard blue LED | GPIO2 | on the board | `led_on`, `led_brightness` |
| 2-digit 7-segment board with BCD decoder (optional) | A, B, C, D: GPIO16, 17, 18, 19; EN1 (left digit): GPIO21; EN2 (right digit): GPIO22; DP1: GPIO23 | VCC to **3V3** first, GND | local view only |

Notes
- Pins 0, 2 (only after boot), 5, 12 and 15 are strapping pins; 0, 5, 12 and 15 are left free.
  GPIO34 to 39 are input-only.
- The display pins are a proposal: confirm which digit EN1 drives, which digit DP1 belongs to, the
  three unlabelled pins above EN2, and whether EN/DP are active high; then set `BOARD_HAS_DISPLAY`.
- Not used in this demo (kept for later): LDR, IR obstacle sensor, L293D driver and gear motor.
