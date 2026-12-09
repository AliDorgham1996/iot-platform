/* The two FreeRTOS tasks of the port (see rtos_config.h for the layout). [impl REQ-FW-011] */
#ifndef TASKS_H
#define TASKS_H

#include <stdint.h>

#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

/* Starts iotp_app: owns device state, handles every event, publishes. */
void app_task_start(QueueHandle_t events, uint32_t boot);
/* Starts iotp_sensor: samples the inputs and posts APP_EVT_SAMPLE events. */
void sensor_task_start(QueueHandle_t events);

#endif /* TASKS_H */
