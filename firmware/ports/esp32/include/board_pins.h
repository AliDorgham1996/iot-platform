/* Pin map of Ali's ESP32 DevKit (38 pins, ESP32-WROOM-32). See docs/hw/esp32-devkit.md.
 * This is the only file with pin numbers: rewire a part, change its line here, rebuild.
 * board.c checks at compile time that outputs avoid input-only pins and that no pin is used twice.
 * Strapping pins (0, 5, 12, 15) are not used; GPIO2 is the onboard LED and is only driven
 * after boot. [impl REQ-FW-008] */
#ifndef BOARD_PINS_H
#define BOARD_PINS_H

#define BOARD_PIN_DHT11 4          /* DHT11 data, 10 kOhm pull-up (on the module) */
#define BOARD_PIN_PIR 27           /* HC-SR501 OUT, 3.3 V logic, high = motion */
/* LED output. Default: the small blue onboard LED on GPIO2 (not fitted on every 38-pin clone).
 * Without it: wire an LED to a free pin, e.g. GPIO25 -> 330 Ohm -> LED anode (long leg),
 * LED cathode (short leg) -> GND, and set BOARD_PIN_LED to 25. */
#define BOARD_PIN_LED 2
#define BOARD_LED_ON_LEVEL 1       /* 1 = pin high lights the LED (wiring above), 0 = pin low does */

#define BOARD_LED_PWM_HZ 5000U
#define BOARD_LED_PWM_BITS 10U     /* duty 0..1023 */

/* 2-digit 7-segment board with a BCD decoder: shared BCD bus A-D (A = 1, B = 2, C = 4, D = 8),
 * one enable per digit (EN1, EN2, through the board's transistors) and one decimal point (DP1).
 * Off until Ali confirms which digit EN1 drives and the active levels; then set
 * BOARD_HAS_DISPLAY to 1. Power the board's VCC from 3V3 first: a 5 V CMOS decoder may not
 * see the ESP32's 3.3 V outputs as "high". [impl REQ-FW-010] */
#define BOARD_HAS_DISPLAY 1
#define BOARD_PIN_DISP_A 16          /* BCD bit 0 */
#define BOARD_PIN_DISP_B 17          /* BCD bit 1 */
#define BOARD_PIN_DISP_C 18          /* BCD bit 2 */
#define BOARD_PIN_DISP_D 19          /* BCD bit 3 */
#define BOARD_PIN_DISP_EN_LEFT 21    /* header EN1 (tens digit) */
#define BOARD_PIN_DISP_EN_RIGHT 22   /* header EN2 (units digit) */
#define BOARD_PIN_DISP_DP 23         /* header DP1 */
#define BOARD_DISP_DP_DIGIT 1        /* 0 = DP1 belongs to the left digit, 1 = right digit */
#define BOARD_DISP_EN_ON 1           /* level that switches a digit on */
#define BOARD_DISP_DP_ON 1           /* level that lights the decimal point */
#define BOARD_DISP_REFRESH_US 2500U  /* per digit: 200 Hz for the pair, no flicker */

#endif /* BOARD_PINS_H */
