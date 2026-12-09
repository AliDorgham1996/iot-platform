/* iotp_app: the single owner of device state (device_app_t). Waits on the event queue and
 * handles: MQTT connected -> subscribe, announce online; command -> run, ack, report;
 * sample -> store, publish, log digital input changes. Also feeds the 7-segment view and logs free stack.
 * [impl REQ-FW-001] [impl REQ-FW-009] [impl REQ-FW-011] */
#include <stdlib.h>
#include <string.h>

#include "app_events.h"
#include "board.h"
#include "device_app.h"
#include "display.h"
#include "esp_log.h"
#include "esp_task_wdt.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "net.h"
#include "rtos_config.h"
#include "seg7.h"
#include "tasks.h"

#ifndef IOTP_FW_VERSION
#define IOTP_FW_VERSION "0.1.0"
#endif

static const char *TAG = "app";

static StaticTask_t s_tcb;
static StackType_t s_stack[TASK_APP_STACK_BYTES];
static app_event_t s_ev;
static device_app_t s_app;
static channel_value_t s_inputs[DEVICE_TYPE_CHANNEL_COUNT];
static char s_tx[APP_MAX_TELEMETRY_BYTES + 1U];
static char s_ack[256];

static void publish_telemetry(void)
{
  const size_t n = device_app_telemetry(&s_app, s_inputs, net_now_ms(), net_clock_ok(), s_tx, sizeof(s_tx));
  if ((n > 0U) && !net_publish_telemetry(s_tx, n)) {
    ESP_LOGW(TAG, "telemetry not sent (offline)");   /* not buffered yet: see docs/design.md */
  }
}

static void on_connected(void)
{
  /* Subscribe before announcing online, so the catch-up commands sent on "online" arrive. */
  const size_t n = cmd_build_status(true, net_clock_ok(), net_now_ms(), s_tx, sizeof(s_tx));
  if (net_subscribe_commands() && (n > 0U)) {
    (void)net_publish_status(s_tx, n);
  }
  publish_telemetry();
}

static void on_command(const net_command_t *cmd)
{
  const app_cmd_result_t r =
      device_app_handle_command(&s_app, cmd->payload, cmd->len, net_now_ms(), net_clock_ok(), s_ack, sizeof(s_ack));
  if (r.ack_len > 0U) {
    ESP_LOGI(TAG, "command ack: %.*s", (int)r.ack_len, s_ack);
    (void)net_publish_ack(cmd, s_ack, r.ack_len);
  }
  if (r.changed) {
    publish_telemetry();   /* report the new output state at once */
  }
}

static void on_sample(const app_sample_t *sample)
{
  for (size_t i = 0U; i < DEVICE_TYPE_CHANNEL_COUNT; i++) {
    if (!channel_is_output(&DEVICE_TYPE_CHANNELS[i])) {
      const channel_value_t *v = &sample->inputs[i];
      /* Log a digital input change (e.g. the PIR), so it can be checked on the serial monitor. */
      if ((DEVICE_TYPE_CHANNELS[i].kind == CH_DIGITAL_IN) && v->valid && v->is_bool &&
          ((!s_inputs[i].valid) || (s_inputs[i].b != v->b))) {
        ESP_LOGI(TAG, "%s: %s", DEVICE_TYPE_CHANNELS[i].name, v->b ? "true" : "false");
      }
      s_inputs[i] = *v;
    }
  }
  if (sample->publish_now) {
    publish_telemetry();
  }
}

static void report_stacks(void)
{
  const TaskHandle_t sensor = xTaskGetHandle(TASK_SENSOR_NAME);
  ESP_LOGI(TAG, "free stack: %s %u of %u B, %s %u of %u B", TASK_APP_NAME, (unsigned)uxTaskGetStackHighWaterMark(NULL),
           (unsigned)TASK_APP_STACK_BYTES, TASK_SENSOR_NAME,
           (unsigned)((sensor != NULL) ? uxTaskGetStackHighWaterMark(sensor) : 0U), (unsigned)TASK_SENSOR_STACK_BYTES);
}

static void app_task(void *arg)
{
  QueueHandle_t events = (QueueHandle_t)arg;
  seg7_frame_t frame;
  int64_t next_stack_report_ms = 0;

  ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
  for (;;) {
    if (xQueueReceive(events, &s_ev, pdMS_TO_TICKS(TASK_APP_WAIT_MS)) == pdTRUE) {
      switch (s_ev.kind) {
        case APP_EVT_MQTT_CONNECTED:
          on_connected();
          break;
        case APP_EVT_COMMAND:
          on_command(&s_ev.u.command);
          break;
        case APP_EVT_SAMPLE:
          on_sample(&s_ev.u.sample);
          break;
        default:
          break;
      }
    }

    const int64_t now_ms = esp_timer_get_time() / 1000;
    seg7_render(&s_inputs[CH_IDX_TEMPERATURE], &s_inputs[CH_IDX_HUMIDITY], (uint32_t)now_ms, &frame);
    display_show(&frame);
    if (now_ms >= next_stack_report_ms) {
      next_stack_report_ms = now_ms + (int64_t)STACK_REPORT_PERIOD_MS;
      report_stacks();
    }
    ESP_ERROR_CHECK(esp_task_wdt_reset());
  }
}

void app_task_start(QueueHandle_t events, uint32_t boot)
{
  /* Fail-safe: every output is off / at min until the platform re-sends the wanted value. */
  if (!device_app_init(&s_app, DEVICE_TYPE_CHANNELS, DEVICE_TYPE_CHANNEL_COUNT, boot, IOTP_FW_VERSION, board_apply_output,
                       NULL)) {
    ESP_LOGE(TAG, "bad channel table");
    abort();
  }
  (void)memset(s_inputs, 0, sizeof(s_inputs));
  TaskHandle_t t = xTaskCreateStaticPinnedToCore(app_task, TASK_APP_NAME, TASK_APP_STACK_BYTES, events, TASK_APP_PRIO,
                                                 s_stack, &s_tcb, RTOS_APP_CORE);
  configASSERT(t != NULL);
}
