/* Connectivity service for the ESP32 port: Wi-Fi station, SNTP and the MQTT 5 client.
 * Callbacks only copy data into the bounded app event queue; the app task does the work.
 * [impl REQ-FW-009] [impl REQ-FW-011] */
#ifndef NET_H
#define NET_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "app_events.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

/* MQTT callbacks post APP_EVT_MQTT_CONNECTED and APP_EVT_COMMAND into `events` (never block). */
void net_start(QueueHandle_t events);
bool net_clock_ok(void);
int64_t net_now_ms(void);
bool net_mqtt_connected(void);
bool net_subscribe_commands(void);
bool net_publish_telemetry(const char *payload, size_t len);
bool net_publish_status(const char *payload, size_t len);
bool net_publish_ack(const net_command_t *cmd, const char *payload, size_t len);

#endif /* NET_H */
