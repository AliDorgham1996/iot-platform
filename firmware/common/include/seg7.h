/* Local 2-digit 7-segment view of the DHT11 values (no platform channel). Alternates
 * temperature and humidity; humidity is marked by the right decimal point. Portable: the
 * port only multiplexes the two patterns. [impl REQ-FW-010] */
#ifndef SEG7_H
#define SEG7_H

#include <stdint.h>

#include "channel.h"

/* Segment bits: a = bit 0 ... g = bit 6, decimal point = bit 7 (1 = lit). */
#define SEG7_DP 0x80U
#define SEG7_PHASE_MS 3000U

uint8_t seg7_glyph(char c);

/* Two digit patterns (left, right) for the value: -9..99 rounded, else "--". */
void seg7_number(const channel_value_t *v, uint8_t out[2]);

/* What to show at time t: temperature for SEG7_PHASE_MS, then humidity with the right DP. */
void seg7_render(const channel_value_t *temperature, const channel_value_t *humidity, uint32_t t_ms, uint8_t out[2]);

#endif /* SEG7_H */
