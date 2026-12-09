/* [impl REQ-FW-010] */
#include "seg7.h"

#include <math.h>

/*  aaa
 * f   b
 *  ggg
 * e   c
 *  ddd   */
static const uint8_t DIGITS[10] = { 0x3FU, 0x06U, 0x5BU, 0x4FU, 0x66U, 0x6DU, 0x7DU, 0x07U, 0x7FU, 0x6FU };
#define SEG7_MINUS 0x40U
#define SEG7_BLANK 0x00U

uint8_t seg7_glyph(char c)
{
  uint8_t g = SEG7_BLANK;
  if ((c >= '0') && (c <= '9')) {
    g = DIGITS[(unsigned)c - (unsigned)'0'];
  } else if (c == '-') {
    g = SEG7_MINUS;
  } else {
    g = SEG7_BLANK;
  }
  return g;
}

void seg7_number(const channel_value_t *v, uint8_t out[2])
{
  out[0] = SEG7_MINUS;
  out[1] = SEG7_MINUS;
  if ((v != NULL) && v->valid && (!v->is_bool) && (isfinite(v->num) != 0)) {
    const double r = round(v->num);
    if ((r >= 0.0) && (r <= 99.0)) {
      const unsigned n = (unsigned)r;
      out[0] = (n >= 10U) ? DIGITS[n / 10U] : SEG7_BLANK;
      out[1] = DIGITS[n % 10U];
    } else if ((r < 0.0) && (r >= -9.0)) {
      out[0] = SEG7_MINUS;
      out[1] = DIGITS[(unsigned)(-r)];
    } else {
      /* out of what two digits can show: "--" */
    }
  }
}

void seg7_render(const channel_value_t *temperature, const channel_value_t *humidity, uint32_t t_ms, uint8_t out[2])
{
  if (((t_ms / SEG7_PHASE_MS) % 2U) == 0U) {
    seg7_number(temperature, out);
  } else {
    seg7_number(humidity, out);
    out[1] = (uint8_t)(out[1] | SEG7_DP);
  }
}
