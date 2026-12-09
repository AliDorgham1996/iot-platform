/* Connectivity service for the ESP32 port: Wi-Fi station, SNTP and the MQTT 5 client.
 * Callbacks only copy data into a bounded queue; the app task does the work. [impl REQ-FW-009] */
#ifndef NET_H
#define NET_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"

#define NET_CMD_MAX 1024U
#define NET_TOPIC_MAX 128U
#define NET_CORR_MAX 64U
#define NET_CMD_QUEUE_LEN 4U

typedef struct {
  size_t len;
  char payload[NET_CMD_MAX + 1U];
  char response_topic[NET_TOPIC_MAX + 1U];
  size_t corr_len;
  uint8_t corr[NET_CORR_MAX];
} net_command_t;

void net_start(QueueHandle_t commands);
bool net_clock_ok(void);
int64_t net_now_ms(void);
bool net_mqtt_connected(void);
/* True once after each (re)connect, so the app subscribes and announces itself. */
bool net_take_connected_edge(void);
bool net_subscribe_commands(void);
bool net_publish_telemetry(const char *payload, size_t len);
bool net_publish_status(const char *payload, size_t len);
bool net_publish_ack(const net_command_t *cmd, const char *payload, size_t len);

#endif /* NET_H */
