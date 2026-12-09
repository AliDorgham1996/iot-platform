/* BCD display driver: every BOARD_DISP_REFRESH_US the timer switches the shown digit off,
 * puts the other digit's BCD code (and the DP, on its digit only) on the bus, and switches
 * that digit on. Short and non-blocking (esp_timer task). [impl REQ-FW-010] */
#include "display.h"

#include "board_pins.h"

#if BOARD_HAS_DISPLAY
#include <stdbool.h>

#include "driver/gpio.h"
#include "esp_timer.h"

static const int BCD_PINS[4] = { BOARD_PIN_DISP_A, BOARD_PIN_DISP_B, BOARD_PIN_DISP_C, BOARD_PIN_DISP_D };
static const int EN_PINS[2] = { BOARD_PIN_DISP_EN_LEFT, BOARD_PIN_DISP_EN_RIGHT };

/* Packed frame, written by the app task and read by the timer in one 16-bit access:
 * bits 0-3 left BCD, bit 4 left on, bits 8-11 right BCD, bit 12 right on, bit 15 DP. */
static volatile uint16_t s_frame = 0U;
static unsigned s_digit = 0U;
static esp_timer_handle_t s_timer = NULL;

static int level(bool on, int on_level)
{
  return on ? on_level : (1 - on_level);
}

static void refresh(void *arg)
{
  (void)arg;
  const uint16_t frame = s_frame;
  const unsigned next = 1U - s_digit;
  const uint16_t part = (uint16_t)((next == 0U) ? (frame & 0x1FU) : ((frame >> 8U) & 0x1FU));
  const bool dp = ((frame & 0x8000U) != 0U) && (next == (unsigned)BOARD_DISP_DP_DIGIT);

  (void)gpio_set_level((gpio_num_t)EN_PINS[s_digit], level(false, BOARD_DISP_EN_ON));
  for (unsigned i = 0U; i < 4U; i++) {
    (void)gpio_set_level((gpio_num_t)BCD_PINS[i], (int)((part >> i) & 1U));
  }
  (void)gpio_set_level((gpio_num_t)BOARD_PIN_DISP_DP, level(dp, BOARD_DISP_DP_ON));
  (void)gpio_set_level((gpio_num_t)EN_PINS[next], level((part & 0x10U) != 0U, BOARD_DISP_EN_ON));
  s_digit = next;
}

void display_init(void)
{
  uint64_t mask = (1ULL << (unsigned)BOARD_PIN_DISP_DP) | (1ULL << (unsigned)EN_PINS[0]) | (1ULL << (unsigned)EN_PINS[1]);
  for (unsigned i = 0U; i < 4U; i++) {
    mask |= 1ULL << (unsigned)BCD_PINS[i];
  }
  const gpio_config_t io = { .pin_bit_mask = mask, .mode = GPIO_MODE_OUTPUT, .intr_type = GPIO_INTR_DISABLE };
  ESP_ERROR_CHECK(gpio_config(&io));
  (void)gpio_set_level((gpio_num_t)EN_PINS[0], level(false, BOARD_DISP_EN_ON));
  (void)gpio_set_level((gpio_num_t)EN_PINS[1], level(false, BOARD_DISP_EN_ON));
  (void)gpio_set_level((gpio_num_t)BOARD_PIN_DISP_DP, level(false, BOARD_DISP_DP_ON));
  const esp_timer_create_args_t args = { .callback = refresh, .name = "seg7" };
  ESP_ERROR_CHECK(esp_timer_create(&args, &s_timer));
  ESP_ERROR_CHECK(esp_timer_start_periodic(s_timer, BOARD_DISP_REFRESH_US));
}

void display_show(const seg7_frame_t *frame)
{
  uint16_t packed = 0U;
  for (unsigned i = 0U; i < 2U; i++) {
    const uint16_t d = (uint16_t)((frame->digit[i].bcd & 0x0FU) | (frame->digit[i].on ? 0x10U : 0U));
    packed = (uint16_t)(packed | (uint16_t)(d << (8U * i)));
  }
  if (frame->dp) {
    packed = (uint16_t)(packed | 0x8000U);
  }
  s_frame = packed;
}

#else /* no display wired yet */

void display_init(void) {}
void display_show(const seg7_frame_t *frame) { (void)frame; }

#endif
