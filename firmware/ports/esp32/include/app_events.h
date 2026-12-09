/* Events into the app task (the single owner of device state). [impl REQ-FW-011] */
#ifndef APP_EVENTS_H
#define APP_EVENTS_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "channel.h"
#include "device_type_cfg.h"

#define NET_CMD_MAX 1024U
#define NET_TOPIC_MAX 128U
#define NET_CORR_MAX 64U

typedef enum {
  APP_EVT_MQTT_CONNECTED = 0,   /* subscribe, then announce online */
  APP_EVT_COMMAND,              /* a message on .../cmd */
  APP_EVT_SAMPLE                /* new input readings */
} app_event_kind_t;

typedef struct {
  size_t len;
  char payload[NET_CMD_MAX + 1U];
  char response_topic[NET_TOPIC_MAX + 1U];
  size_t corr_len;
  uint8_t corr[NET_CORR_MAX];
} net_command_t;

typedef struct {
  channel_value_t inputs[DEVICE_TYPE_CHANNEL_COUNT];  /* input channels only */
  bool publish_now;                                   /* a digital input changed, or the period is due */
} app_sample_t;

typedef struct {
  app_event_kind_t kind;
  union {
    net_command_t command;
    app_sample_t sample;
  } u;
} app_event_t;

#endif /* APP_EVENTS_H */
