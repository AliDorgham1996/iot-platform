/* DHT11 driver. Timing from the DHT11 datasheet: host start low >= 18 ms, sensor answers
 * 80 us low + 80 us high, then 40 bits of 50 us low + 26-28 us (0) or 70 us (1) high.
 * [impl REQ-FW-008] */
#include "dht11.h"

#include "driver/gpio.h"
#include "esp_rom_sys.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"

#define DHT11_TIMEOUT_US 120
#define DHT11_ONE_THRESHOLD_US 48

static portMUX_TYPE s_dht_mux = portMUX_INITIALIZER_UNLOCKED;

/* Waits while the line has `level`; returns the time spent or -1 on timeout. */
static int32_t wait_while(int gpio, int level)
{
  const int64_t start = esp_timer_get_time();
  int32_t spent = 0;
  while (gpio_get_level((gpio_num_t)gpio) == level) {
    spent = (int32_t)(esp_timer_get_time() - start);
    if (spent > DHT11_TIMEOUT_US) {
      return -1;
    }
  }
  return spent;
}

bool dht11_read(int gpio, dht11_reading_t *out)
{
  uint8_t data[5] = { 0U, 0U, 0U, 0U, 0U };
  bool ok = true;

  /* Start signal: pull low for 20 ms (task delay, interrupts on), then release. */
  (void)gpio_set_direction((gpio_num_t)gpio, GPIO_MODE_OUTPUT_OD);
  (void)gpio_set_level((gpio_num_t)gpio, 0);
  vTaskDelay(pdMS_TO_TICKS(20));

  portENTER_CRITICAL(&s_dht_mux);
  (void)gpio_set_level((gpio_num_t)gpio, 1);
  esp_rom_delay_us(30);
  (void)gpio_set_direction((gpio_num_t)gpio, GPIO_MODE_INPUT);
  ok = (wait_while(gpio, 1) >= 0) && (wait_while(gpio, 0) >= 0) && (wait_while(gpio, 1) >= 0);
  for (int bit = 0; ok && (bit < 40); bit++) {
    int32_t high = -1;
    ok = wait_while(gpio, 0) >= 0;
    if (ok) {
      high = wait_while(gpio, 1);
      ok = high >= 0;
    }
    if (ok) {
      data[bit / 8] = (uint8_t)((uint8_t)(data[bit / 8] << 1U) | ((high > DHT11_ONE_THRESHOLD_US) ? 1U : 0U));
    }
  }
  portEXIT_CRITICAL(&s_dht_mux);

  (void)gpio_set_direction((gpio_num_t)gpio, GPIO_MODE_OUTPUT_OD);
  (void)gpio_set_level((gpio_num_t)gpio, 1);

  ok = ok && ((uint8_t)(data[0] + data[1] + data[2] + data[3]) == data[4]);
  if (ok) {
    out->humidity_rh = (float)data[0] + ((float)data[1] / 10.0f);
    out->temperature_c = (float)(data[2] & 0x7FU) + ((float)data[3] / 10.0f);
    if ((data[2] & 0x80U) != 0U) {
      out->temperature_c = -out->temperature_c;
    }
  }
  return ok;
}
