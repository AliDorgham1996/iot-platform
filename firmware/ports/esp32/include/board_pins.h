/* Pin map of Ali's ESP32 DevKit (38 pins, ESP32-WROOM-32). See docs/hw/esp32-devkit.md.
 * This is the only file with pin numbers: rewire a part, change its line here, rebuild.
 * board.c checks at compile time that outputs avoid input-only pins and that no pin is used twice.
 * Strapping pins (0, 5, 12, 15) are not used; GPIO2 is the onboard LED and is only driven
 * after boot. [impl REQ-FW-008] */
#ifndef BOARD_PINS_H
#define BOARD_PINS_H

#define BOARD_PIN_DHT11 4          /* DHT11 data, 10 kOhm pull-up (on the module) */
#define BOARD_PIN_PIR 27           /* HC-SR501 OUT, 3.3 V logic, high = motion */
#define BOARD_PIN_LED 2            /* onboard blue LED, high = on */

#define BOARD_LED_PWM_HZ 5000U
#define BOARD_LED_PWM_BITS 10U     /* duty 0..1023 */

/* 2-digit 7-segment board (multiplexed, one transistor per digit). Off until Ali confirms the
 * board's pin labels and whether segments/digits are active high or low; then set
 * BOARD_HAS_DISPLAY to 1 and adjust the pins below. [impl REQ-FW-010] */
#define BOARD_HAS_DISPLAY 0
#define BOARD_DISP_SEG_PINS { 13, 14, 16, 17, 18, 19, 21, 22 }   /* a b c d e f g dp */
#define BOARD_DISP_DIGIT_PINS { 23, 25 }                           /* left, right */
#define BOARD_DISP_SEG_ON 1      /* level that lights a segment */
#define BOARD_DISP_DIGIT_ON 1    /* level that enables a digit (NPN transistor: high) */
#define BOARD_DISP_REFRESH_US 2500U  /* per digit: 200 Hz for the pair, no flicker */

#endif /* BOARD_PINS_H */
