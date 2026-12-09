/* Multiplexes the 2-digit BCD 7-segment board from a periodic esp_timer. [impl REQ-FW-010] */
#ifndef DISPLAY_H
#define DISPLAY_H

#include "seg7.h"

void display_init(void);
/* Sets what to show (see seg7.h); safe to call from the app task at any time. */
void display_show(const seg7_frame_t *frame);

#endif /* DISPLAY_H */
