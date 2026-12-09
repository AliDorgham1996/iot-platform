/* ESP32 port entry point: boot counter, board, network, then one app task that owns all
 * device logic (layering: CLAUDE.md 6.5, ADR-0006). [impl REQ-FW-001] [impl REQ-FW-009] */
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include "board.h"
#include "device_app.h"
#include "device_type_cfg.h"
#include "display.h"
#include "esp_log.h"
#include "esp_task_wdt.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "net.h"
#include "nvs.h"
#include "nvs_flash.h"
#include "seg7.h"

#ifndef IOTP_FW_VERSION
#define IOTP_FW_VERSION "0.1.0"
#endif

static const char *TAG = "app";

#define APP_TICK_MS 100U
#define TELEMETRY_PERIOD_MS 5000U
#define APP_STACK_WORDS 6144U

static device_app_t s_app;
static channel_value_t s_inputs[DEVICE_TYPE_CHANNEL_COUNT];
static char s_tx[APP_MAX_TELEMETRY_BYTES + 1U];
static char s_ack[256];
static net_command_t s_cmd;

static StaticQueue_t s_queue_mem;
static uint8_t s_queue_buf[NET_CMD_QUEUE_LEN * sizeof(net_command_t)];
static StaticTask_t s_task_mem;
static StackType_t s_task_stack[APP_STACK_WORDS];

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

static void publish_telemetry(void)
{
  const size_t n = device_app_telemetry(&s_app, s_inputs, net_now_ms(), net_clock_ok(), s_tx, sizeof(s_tx));
  if ((n > 0U) && !net_publish_telemetry(s_tx, n)) {
    ESP_LOGW(TAG, "telemetry not sent (offline)");   /* not buffered yet: see docs/design.md */
  }
}

static void app_task(void *arg)
{
  QueueHandle_t commands = (QueueHandle_t)arg;
  uint32_t since_telemetry = TELEMETRY_PERIOD_MS;
  uint8_t digits[2];

  ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
  for (;;) {
    ESP_ERROR_CHECK(esp_task_wdt_reset());

    /* Subscribe before announcing online, so the catch-up commands sent on "online" arrive. */
    if (net_take_connected_edge()) {
      const size_t n = cmd_build_status(true, net_clock_ok(), net_now_ms(), s_tx, sizeof(s_tx));
      if (net_subscribe_commands() && (n > 0U)) {
        (void)net_publish_status(s_tx, n);
      }
      since_telemetry = TELEMETRY_PERIOD_MS;
    }

    while (xQueueReceive(commands, &s_cmd, 0) == pdTRUE) {
      const app_cmd_result_t r =
          device_app_handle_command(&s_app, s_cmd.payload, s_cmd.len, net_now_ms(), net_clock_ok(), s_ack, sizeof(s_ack));
      if (r.ack_len > 0U) {
        (void)net_publish_ack(&s_cmd, s_ack, r.ack_len);
      }
      if (r.changed) {
        publish_telemetry();   /* report the new output state at once */
      }
    }

    if (board_poll_motion(s_inputs)) {
      publish_telemetry();     /* digital inputs are event driven */
    }

    since_telemetry += APP_TICK_MS;
    if (since_telemetry >= TELEMETRY_PERIOD_MS) {
      since_telemetry = 0U;
      board_read_climate(s_inputs);
      publish_telemetry();
    }

    seg7_render(&s_inputs[CH_IDX_TEMPERATURE], &s_inputs[CH_IDX_HUMIDITY], (uint32_t)(esp_timer_get_time() / 1000), digits);
    display_show(digits);

    vTaskDelay(pdMS_TO_TICKS(APP_TICK_MS));
  }
}

void app_main(void)
{
  const uint32_t boot = next_boot_count();
  ESP_LOGI(TAG, "iotp firmware %s, device type %s, boot %lu", IOTP_FW_VERSION, DEVICE_TYPE_NAME, (unsigned long)boot);

  board_init();
  display_init();
  /* Fail-safe: every output is off / at min until the platform re-sends the wanted value. */
  if (!device_app_init(&s_app, DEVICE_TYPE_CHANNELS, DEVICE_TYPE_CHANNEL_COUNT, boot, IOTP_FW_VERSION, board_apply_output,
                       NULL)) {
    ESP_LOGE(TAG, "bad channel table");
    abort();
  }
  (void)memset(s_inputs, 0, sizeof(s_inputs));

  QueueHandle_t commands = xQueueCreateStatic(NET_CMD_QUEUE_LEN, sizeof(net_command_t), s_queue_buf, &s_queue_mem);
  net_start(commands);
  (void)xTaskCreateStatic(app_task, "iotp_app", APP_STACK_WORDS, commands, 5, s_task_stack, &s_task_mem);
}
