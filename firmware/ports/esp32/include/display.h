/* Multiplexes the 2-digit 7-segment board from a periodic esp_timer. [impl REQ-FW-010] */
#ifndef DISPLAY_H
#define DISPLAY_H

#include <stdint.h>

void display_init(void);
/* Sets the two segment patterns (see seg7.h); safe to call from the app task at any time. */
void display_show(const uint8_t digits[2]);

#endif /* DISPLAY_H */
