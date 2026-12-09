/* [impl REQ-FW-010] */
#include "display.h"

#include "board_pins.h"

#if BOARD_HAS_DISPLAY
#include <stdbool.h>

#include "driver/gpio.h"
#include "esp_timer.h"

static const int SEG_PINS[8] = BOARD_DISP_SEG_PINS;
static const int DIGIT_PINS[2] = BOARD_DISP_DIGIT_PINS;
static volatile uint16_t s_patterns = 0U;   /* left in the low byte, right in the high byte */
static unsigned s_digit = 0U;
static esp_timer_handle_t s_timer = NULL;

static int level(bool on, int on_level)
{
  return on ? on_level : (1 - on_level);
}

/* Short and non-blocking: switch the previous digit off, set segments, switch the next on. */
static void refresh(void *arg)
{
  (void)arg;
  const uint16_t both = s_patterns;
  const uint8_t pattern = (uint8_t)((s_digit == 0U) ? (both & 0xFFU) : (both >> 8U));
  (void)gpio_set_level((gpio_num_t)DIGIT_PINS[1U - s_digit], level(false, BOARD_DISP_DIGIT_ON));
  for (unsigned i = 0U; i < 8U; i++) {
    (void)gpio_set_level((gpio_num_t)SEG_PINS[i], level(((pattern >> i) & 1U) != 0U, BOARD_DISP_SEG_ON));
  }
  (void)gpio_set_level((gpio_num_t)DIGIT_PINS[s_digit], level(true, BOARD_DISP_DIGIT_ON));
  s_digit = 1U - s_digit;
}

void display_init(void)
{
  uint64_t mask = 0U;
  for (unsigned i = 0U; i < 8U; i++) {
    mask |= 1ULL << (unsigned)SEG_PINS[i];
  }
  mask |= (1ULL << (unsigned)DIGIT_PINS[0]) | (1ULL << (unsigned)DIGIT_PINS[1]);
  const gpio_config_t io = { .pin_bit_mask = mask, .mode = GPIO_MODE_OUTPUT, .intr_type = GPIO_INTR_DISABLE };
  ESP_ERROR_CHECK(gpio_config(&io));
  (void)gpio_set_level((gpio_num_t)DIGIT_PINS[0], level(false, BOARD_DISP_DIGIT_ON));
  (void)gpio_set_level((gpio_num_t)DIGIT_PINS[1], level(false, BOARD_DISP_DIGIT_ON));
  const esp_timer_create_args_t args = { .callback = refresh, .name = "seg7" };
  ESP_ERROR_CHECK(esp_timer_create(&args, &s_timer));
  ESP_ERROR_CHECK(esp_timer_start_periodic(s_timer, BOARD_DISP_REFRESH_US));
}

void display_show(const uint8_t digits[2])
{
  s_patterns = (uint16_t)((uint16_t)digits[0] | (uint16_t)((uint16_t)digits[1] << 8U));
}

#else /* no display wired yet */

void display_init(void) {}
void display_show(const uint8_t digits[2]) { (void)digits; }

#endif
