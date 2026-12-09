/* FreeRTOS layout of the ESP32 port in one place: tasks, priorities, stacks, periods and
 * queue sizes. Change timing here, like pins in board_pins.h. FreeRTOS itself is configured
 * by ESP-IDF (sdkconfig.defaults / menuconfig), not by a FreeRTOSConfig.h of ours.
 * [impl REQ-FW-011]
 *
 *   core 0: ESP-IDF tasks: Wi-Fi, lwIP (tcpip), esp-mqtt, event loop, esp_timer
 *   core 1: iotp_app    (prio 5)  owns all device state; handles events, publishes
 *           iotp_sensor (prio 4)  samples PIR and DHT11, sends readings to iotp_app
 *           display multiplexing runs in the esp_timer task (2.5 ms callback, no blocking)
 *
 * Tasks talk only through one bounded queue (app events); no shared variables, no locks. */
#ifndef RTOS_CONFIG_H
#define RTOS_CONFIG_H

#define RTOS_APP_CORE 1

#define TASK_APP_NAME "iotp_app"
#define TASK_APP_PRIO 5U
#define TASK_APP_STACK_BYTES 6144U       /* ESP-IDF counts stack in bytes */
#define TASK_APP_WAIT_MS 100U            /* max wait for an event; display refresh rate */

#define TASK_SENSOR_NAME "iotp_sensor"
#define TASK_SENSOR_PRIO 4U
#define TASK_SENSOR_STACK_BYTES 3072U
#define SENSOR_POLL_MS 50U               /* PIR polling; a change is sent at once */
#define SENSOR_CLIMATE_PERIOD_MS 5000U   /* DHT11 read + periodic telemetry (DHT11 needs >= 1 s) */

#define APP_EVENT_QUEUE_LEN 8U           /* commands and readings; full queue drops the event */
#define STACK_REPORT_PERIOD_MS 60000U    /* log free stack of our tasks (target: >= 25 % free) */

#endif /* RTOS_CONFIG_H */
