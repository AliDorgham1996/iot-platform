/* [impl REQ-FW-010] */
#include "seg7.h"

#include <math.h>

void seg7_number(const channel_value_t *v, seg7_frame_t *out)
{
  out->digit[0].on = false;
  out->digit[0].bcd = 0U;
  out->digit[1].on = false;
  out->digit[1].bcd = 0U;
  out->dp = false;
  if ((v != NULL) && v->valid && (!v->is_bool) && (isfinite(v->num) != 0)) {
    const double r = round(v->num);
    if ((r >= 0.0) && (r <= 99.0)) {
      const unsigned n = (unsigned)r;
      out->digit[0].on = n >= 10U;
      out->digit[0].bcd = (uint8_t)(n / 10U);
      out->digit[1].on = true;
      out->digit[1].bcd = (uint8_t)(n % 10U);
    }
  }
}

void seg7_render(const channel_value_t *temperature, const channel_value_t *humidity, uint32_t t_ms, seg7_frame_t *out)
{
  if (((t_ms / SEG7_PHASE_MS) % 2U) == 0U) {
    seg7_number(temperature, out);
  } else {
    seg7_number(humidity, out);
    out->dp = true;
  }
}
