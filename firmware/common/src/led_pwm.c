/* [impl REQ-FW-008] */
#include "led_pwm.h"

#include <math.h>

uint32_t led_pwm_duty(bool on, double percent, uint32_t duty_max)
{
  uint32_t duty = 0U;

  if (on && (isfinite(percent) != 0) && (percent > 0.0)) {
    const double p = (percent > 100.0) ? 1.0 : (percent / 100.0);
    const double d = round(pow(p, LED_PWM_GAMMA) * (double)duty_max);
    duty = (d < 1.0) ? 1U : (uint32_t)d;   /* any level above 0 % still glows */
  }
  return duty;
}
