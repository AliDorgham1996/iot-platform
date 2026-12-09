/* Board I/O. board_apply_output() runs only in iotp_app; board_poll_motion() and
 * board_read_climate() run only in iotp_sensor, so no state is shared between tasks.
 * [impl REQ-FW-008] */
#include "board.h"

#include <math.h>

#include "board_pins.h"
#include "device_type_cfg.h"
#include "dht11.h"
#include "driver/gpio.h"
#include "driver/ledc.h"
#include "esp_log.h"
#include "esp_timer.h"

static const char *TAG = "board";

/* Pin sanity at compile time (pins come from board_pins.h only). GPIO34-39 are input-only. */
_Static_assert(BOARD_PIN_LED < 34, "LED needs an output-capable pin");
_Static_assert((BOARD_LED_ON_LEVEL == 0) || (BOARD_LED_ON_LEVEL == 1), "BOARD_LED_ON_LEVEL is 0 or 1");
_Static_assert((BOARD_PIN_DHT11 < 34), "DHT11 data must be bidirectional (not GPIO34-39)");
_Static_assert((BOARD_PIN_DHT11 != BOARD_PIN_PIR) && (BOARD_PIN_DHT11 != BOARD_PIN_LED) && (BOARD_PIN_PIR != BOARD_PIN_LED),
               "each part needs its own pin");
#if BOARD_HAS_DISPLAY
_Static_assert((BOARD_PIN_DISP_A < 34) && (BOARD_PIN_DISP_B < 34) && (BOARD_PIN_DISP_C < 34) && (BOARD_PIN_DISP_D < 34) &&
                   (BOARD_PIN_DISP_EN_LEFT < 34) && (BOARD_PIN_DISP_EN_RIGHT < 34) && (BOARD_PIN_DISP_DP < 34),
               "display pins must be output-capable");
_Static_assert((BOARD_PIN_LED != BOARD_PIN_DISP_A) && (BOARD_PIN_LED != BOARD_PIN_DISP_B) && (BOARD_PIN_LED != BOARD_PIN_DISP_C) &&
                   (BOARD_PIN_LED != BOARD_PIN_DISP_D) && (BOARD_PIN_LED != BOARD_PIN_DISP_EN_LEFT) &&
                   (BOARD_PIN_LED != BOARD_PIN_DISP_EN_RIGHT) && (BOARD_PIN_LED != BOARD_PIN_DISP_DP),
               "LED pin is already used by the display");
#endif

#define LED_DUTY_MAX ((1U << BOARD_LED_PWM_BITS) - 1U)
#define DHT11_MIN_INTERVAL_US 1000000LL

static bool s_led_on = false;
static double s_brightness = 0.0;
static int s_last_motion = -1;
static int64_t s_last_dht_us = -DHT11_MIN_INTERVAL_US;

static void led_update(void)
{
  /* "On" means full brightness; otherwise the brightness value dims the LED (0 = off). */
  const double percent = s_led_on ? 100.0 : s_brightness;
  const uint32_t duty = (uint32_t)lround((percent / 100.0) * (double)LED_DUTY_MAX);
  (void)ledc_set_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0, duty);
  (void)ledc_update_duty(LEDC_LOW_SPEED_MODE, LEDC_CHANNEL_0);
}

void board_init(void)
{
  const gpio_config_t pir = {
    .pin_bit_mask = 1ULL << BOARD_PIN_PIR,
    .mode = GPIO_MODE_INPUT,
    .pull_up_en = GPIO_PULLUP_DISABLE,
    .pull_down_en = GPIO_PULLDOWN_ENABLE,   /* no PIR connected reads "no motion" */
    .intr_type = GPIO_INTR_DISABLE,
  };
  ESP_ERROR_CHECK(gpio_config(&pir));

  const gpio_config_t dht = {
    .pin_bit_mask = 1ULL << BOARD_PIN_DHT11,
    .mode = GPIO_MODE_INPUT_OUTPUT_OD,
    .pull_up_en = GPIO_PULLUP_ENABLE,
    .pull_down_en = GPIO_PULLDOWN_DISABLE,
    .intr_type = GPIO_INTR_DISABLE,
  };
  ESP_ERROR_CHECK(gpio_config(&dht));
  (void)gpio_set_level((gpio_num_t)BOARD_PIN_DHT11, 1);

  const ledc_timer_config_t timer = {
    .speed_mode = LEDC_LOW_SPEED_MODE,
    .duty_resolution = (ledc_timer_bit_t)BOARD_LED_PWM_BITS,
    .timer_num = LEDC_TIMER_0,
    .freq_hz = BOARD_LED_PWM_HZ,
    .clk_cfg = LEDC_AUTO_CLK,
  };
  ESP_ERROR_CHECK(ledc_timer_config(&timer));
  const ledc_channel_config_t channel = {
    .gpio_num = BOARD_PIN_LED,
    .speed_mode = LEDC_LOW_SPEED_MODE,
    .channel = LEDC_CHANNEL_0,
    .intr_type = LEDC_INTR_DISABLE,
    .timer_sel = LEDC_TIMER_0,
    .duty = 0,   /* fail-safe: off until the app applies a value */
    .hpoint = 0,
    .flags = { .output_invert = (BOARD_LED_ON_LEVEL == 0) ? 1U : 0U },
  };
  ESP_ERROR_CHECK(ledc_channel_config(&channel));
}

void board_apply_output(void *ctx, size_t index, const channel_value_t *value)
{
  (void)ctx;
  if (index == CH_IDX_LED_ON) {
    s_led_on = value->is_bool && value->b;
  } else if (index == CH_IDX_LED_BRIGHTNESS) {
    s_brightness = value->is_bool ? 0.0 : value->num;
  } else {
    ESP_LOGW(TAG, "no output wired for channel %u", (unsigned)index);
  }
  led_update();
}

bool board_poll_motion(channel_value_t *inputs)
{
  const int level = gpio_get_level((gpio_num_t)BOARD_PIN_PIR);
  const bool changed = (s_last_motion >= 0) && (level != s_last_motion);
  s_last_motion = level;
  inputs[CH_IDX_MOTION] = (channel_value_t){ true, true, level != 0, 0.0 };
  return changed;
}

void board_read_climate(channel_value_t *inputs)
{
  const int64_t now = esp_timer_get_time();
  if ((now - s_last_dht_us) >= DHT11_MIN_INTERVAL_US) {
    dht11_reading_t r;
    s_last_dht_us = now;
    if (dht11_read(BOARD_PIN_DHT11, &r)) {
      inputs[CH_IDX_TEMPERATURE] = (channel_value_t){ true, false, false, (double)r.temperature_c };
      inputs[CH_IDX_HUMIDITY] = (channel_value_t){ true, false, false, (double)r.humidity_rh };
    } else {
      ESP_LOGW(TAG, "DHT11 read failed");
      inputs[CH_IDX_TEMPERATURE].valid = false;
      inputs[CH_IDX_HUMIDITY].valid = false;
    }
  }
}
