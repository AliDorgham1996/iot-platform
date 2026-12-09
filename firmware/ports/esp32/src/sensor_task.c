/* iotp_sensor: polls the PIR every SENSOR_POLL_MS (a change is sent at once) and reads the
 * DHT11 every SENSOR_CLIMATE_PERIOD_MS (that sample also triggers periodic telemetry).
 * Owns the input hardware; never touches device state. [impl REQ-FW-008] [impl REQ-FW-011] */
#include <string.h>

#include "app_events.h"
#include "board.h"
#include "esp_log.h"
#include "esp_task_wdt.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "rtos_config.h"
#include "tasks.h"

static const char *TAG = "sensor";

static StaticTask_t s_tcb;
static StackType_t s_stack[TASK_SENSOR_STACK_BYTES];
static app_event_t s_ev;   /* static: an event is ~1.2 KB, too big for this task's stack */

static void sensor_task(void *arg)
{
  QueueHandle_t events = (QueueHandle_t)arg;
  channel_value_t inputs[DEVICE_TYPE_CHANNEL_COUNT];
  TickType_t last_wake = xTaskGetTickCount();
  uint32_t since_climate = SENSOR_CLIMATE_PERIOD_MS;   /* read at once after start */

  (void)memset(inputs, 0, sizeof(inputs));
  ESP_ERROR_CHECK(esp_task_wdt_add(NULL));
  for (;;) {
    bool send = board_poll_motion(inputs);
    since_climate += SENSOR_POLL_MS;
    if (since_climate >= SENSOR_CLIMATE_PERIOD_MS) {
      since_climate = 0U;
      board_read_climate(inputs);
      send = true;
    }
    if (send) {
      s_ev.kind = APP_EVT_SAMPLE;
      (void)memcpy(s_ev.u.sample.inputs, inputs, sizeof(inputs));
      s_ev.u.sample.publish_now = true;
      if (xQueueSend(events, &s_ev, 0) != pdTRUE) {
        ESP_LOGW(TAG, "event queue full, sample dropped");
      }
    }
    ESP_ERROR_CHECK(esp_task_wdt_reset());
    vTaskDelayUntil(&last_wake, pdMS_TO_TICKS(SENSOR_POLL_MS));
  }
}

void sensor_task_start(QueueHandle_t events)
{
  TaskHandle_t t = xTaskCreateStaticPinnedToCore(sensor_task, TASK_SENSOR_NAME, TASK_SENSOR_STACK_BYTES, events,
                                                 TASK_SENSOR_PRIO, s_stack, &s_tcb, RTOS_APP_CORE);
  configASSERT(t != NULL);
}
