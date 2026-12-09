/* LED duty from the two LED outputs: led_on is the switch, led_brightness the level.
 * Gamma-corrected so equal slider steps look like equal brightness steps. Portable.
 * [impl REQ-FW-008] */
#ifndef LED_PWM_H
#define LED_PWM_H

#include <stdbool.h>
#include <stdint.h>

#define LED_PWM_GAMMA 2.2

/* Duty 0..duty_max: 0 when off; else (percent/100)^gamma * duty_max, at least 1 for percent > 0.
 * percent is clamped to 0..100; a non-finite percent gives 0. */
uint32_t led_pwm_duty(bool on, double percent, uint32_t duty_max);

#endif /* LED_PWM_H */
