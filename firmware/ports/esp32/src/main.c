/* ESP32 port entry point: boot counter, board, event queue, tasks, network.
 * Task layout: include/rtos_config.h. Pins: include/board_pins.h.
 * [impl REQ-FW-001] [impl REQ-FW-011] */
#include <stdint.h>

#include "app_events.h"
#include "board.h"
#include "device_type_cfg.h"
#include "display.h"
#include "esp_log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "net.h"
#include "nvs.h"
#include "nvs_flash.h"
#include "rtos_config.h"
#include "tasks.h"

static const char *TAG = "main";

static StaticQueue_t s_queue;
static uint8_t s_queue_buf[APP_EVENT_QUEUE_LEN * sizeof(app_event_t)];

/* Boot counter in NVS (contract v1 "boot"). Survives resets; the seq restarts at 0. */
static uint32_t next_boot_count(void)
{
  nvs_handle_t h;
  uint32_t boot = 0U;
  esp_err_t err = nvs_flash_init();
  if ((err == ESP_ERR_NVS_NO_FREE_PAGES) || (err == ESP_ERR_NVS_NEW_VERSION_FOUND)) {
    ESP_ERROR_CHECK(nvs_flash_erase());
    err = nvs_flash_init();
  }
  ESP_ERROR_CHECK(err);
  if (nvs_open("iotp", NVS_READWRITE, &h) == ESP_OK) {
    (void)nvs_get_u32(h, "boot", &boot);
    boot++;
    (void)nvs_set_u32(h, "boot", boot);
    (void)nvs_commit(h);
    nvs_close(h);
  }
  return boot;
}

void app_main(void)
{
  const uint32_t boot = next_boot_count();
  ESP_LOGI(TAG, "iotp firmware, device type %s, boot %lu", DEVICE_TYPE_NAME, (unsigned long)boot);

  board_init();     /* outputs off before anything else runs */
  display_init();
  QueueHandle_t events = xQueueCreateStatic(APP_EVENT_QUEUE_LEN, sizeof(app_event_t), s_queue_buf, &s_queue);
  configASSERT(events != NULL);
  app_task_start(events, boot);
  sensor_task_start(events);
  net_start(events);
}
