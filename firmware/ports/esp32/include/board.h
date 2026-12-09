/* Board I/O for the ESP32 port: inputs are sampled into channel values, outputs are driven
 * from the application's checked values. [impl REQ-FW-008] */
#ifndef BOARD_H
#define BOARD_H

#include <stdbool.h>
#include <stddef.h>

#include "channel.h"

void board_init(void);
/* app_apply_output_fn: led_on and led_brightness drive the onboard LED. */
void board_apply_output(void *ctx, size_t index, const channel_value_t *value);
/* Reads the PIR; true when it changed since the last call. */
bool board_poll_motion(channel_value_t *inputs);
/* Reads the DHT11 (at most once a second); a failed read marks both values invalid. */
void board_read_climate(channel_value_t *inputs);

#endif /* BOARD_H */
