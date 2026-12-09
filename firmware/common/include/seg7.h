/* Local 2-digit view of the DHT11 values (no platform channel) for a BCD-decoder display
 * board: one shared BCD bus (A-D), one enable per digit, one decimal point. Alternates
 * temperature and humidity; the decimal point marks humidity. Portable: the port only puts
 * the frame on the pins and multiplexes the two digits. [impl REQ-FW-010] */
#ifndef SEG7_H
#define SEG7_H

#include <stdbool.h>
#include <stdint.h>

#include "channel.h"

#define SEG7_PHASE_MS 3000U

typedef struct {
  bool on;       /* false: digit switched off (blank) */
  uint8_t bcd;   /* 0..9 */
} seg7_digit_t;

typedef struct {
  seg7_digit_t digit[2];   /* [0] = left (tens), [1] = right (units) */
  bool dp;                 /* decimal point (shown on the digit wired to DP1) */
} seg7_frame_t;

/* 0..99 rounded: tens blank below 10. Anything else (no reading, below 0, above 99): blank,
 * because a BCD decoder cannot draw a minus sign. */
void seg7_number(const channel_value_t *v, seg7_frame_t *out);

/* Temperature for SEG7_PHASE_MS, then humidity with the decimal point lit, and so on. */
void seg7_render(const channel_value_t *temperature, const channel_value_t *humidity, uint32_t t_ms, seg7_frame_t *out);

#endif /* SEG7_H */
