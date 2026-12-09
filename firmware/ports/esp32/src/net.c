/* [impl REQ-FW-009] [impl REQ-FW-011] */
#include "net.h"

#include <stdio.h>
#include <string.h>
#include <sys/time.h>
#include <time.h>

#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_netif_sntp.h"
#include "esp_wifi.h"
#include "mqtt_client.h"
#if defined(__has_include)
#if !__has_include("site_config.h")
#error "Copy ports/esp32/include/site_config.example.h to site_config.h and fill it in (firmware/README.md)"
#endif
#endif
#include "site_config.h"

static const char *TAG = "net";

/* Any time after 2023-11-14 counts as "set by SNTP" (the RTC starts at 1970 after boot). */
#define CLOCK_VALID_AFTER_S 1700000000LL

static esp_mqtt_client_handle_t s_client = NULL;
static QueueHandle_t s_events = NULL;
static volatile bool s_connected = false;

static char s_topic_telemetry[NET_TOPIC_MAX];
static char s_topic_status[NET_TOPIC_MAX];
static char s_topic_cmd[NET_TOPIC_MAX];
static char s_topic_ack[NET_TOPIC_MAX];
static char s_client_id[NET_TOPIC_MAX];
static const char WILL[] = "{\"v\":1,\"online\":false}";

/* Not on the stack: the MQTT task's stack is small. Only the MQTT task writes it. */
static app_event_t s_rx;

static void post(const app_event_t *ev, const char *what)
{
  if (xQueueSend(s_events, ev, 0) != pdTRUE) {
    ESP_LOGW(TAG, "event queue full, %s dropped", what);
  }
}

static void wifi_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
  (void)arg;
  (void)data;
  if ((base == WIFI_EVENT) && ((id == WIFI_EVENT_STA_START) || (id == WIFI_EVENT_STA_DISCONNECTED))) {
    (void)esp_wifi_connect();   /* the driver retries; MQTT reconnects on its own */
  } else if ((base == IP_EVENT) && (id == IP_EVENT_STA_GOT_IP)) {
    ESP_LOGI(TAG, "Wi-Fi connected");
  } else {
    /* other events are not used */
  }
}

static void mqtt_event(void *arg, esp_event_base_t base, int32_t id, void *data)
{
  (void)arg;
  (void)base;
  const esp_mqtt_event_handle_t ev = (esp_mqtt_event_handle_t)data;

  switch ((esp_mqtt_event_id_t)id) {
    case MQTT_EVENT_CONNECTED:
      s_connected = true;
      ESP_LOGI(TAG, "MQTT connected");
      s_rx.kind = APP_EVT_MQTT_CONNECTED;
      post(&s_rx, "connect event");
      break;
    case MQTT_EVENT_DISCONNECTED:
      s_connected = false;
      ESP_LOGW(TAG, "MQTT disconnected");
      break;
    case MQTT_EVENT_DATA:
      /* Only whole, bounded messages on our own command topic; copy and hand to the app task. */
      if ((ev->current_data_offset == 0) && (ev->data_len == ev->total_data_len) && (ev->data_len > 0) &&
          ((size_t)ev->data_len <= NET_CMD_MAX) && ((size_t)ev->topic_len == strlen(s_topic_cmd)) &&
          (strncmp(ev->topic, s_topic_cmd, (size_t)ev->topic_len) == 0)) {
        net_command_t *c = &s_rx.u.command;
        (void)memset(&s_rx, 0, sizeof(s_rx));
        s_rx.kind = APP_EVT_COMMAND;
        c->len = (size_t)ev->data_len;
        (void)memcpy(c->payload, ev->data, c->len);
        if ((ev->property != NULL) && (ev->property->response_topic != NULL) &&
            (ev->property->response_topic_len > 0) && ((size_t)ev->property->response_topic_len <= NET_TOPIC_MAX)) {
          (void)memcpy(c->response_topic, ev->property->response_topic, (size_t)ev->property->response_topic_len);
        }
        if ((ev->property != NULL) && (ev->property->correlation_data != NULL) &&
            (ev->property->correlation_data_len <= NET_CORR_MAX)) {
          c->corr_len = ev->property->correlation_data_len;
          (void)memcpy(c->corr, ev->property->correlation_data, c->corr_len);
        }
        post(&s_rx, "command (it expires on the server)");
      } else {
        ESP_LOGW(TAG, "ignored a message (wrong topic, fragmented or too big)");
      }
      break;
    default:
      break;
  }
}

void net_start(QueueHandle_t events)
{
  s_events = events;
  (void)snprintf(s_topic_telemetry, sizeof(s_topic_telemetry), "org/%s/dev/%s/telemetry", IOTP_ORG_ID, IOTP_DEVICE_ID);
  (void)snprintf(s_topic_status, sizeof(s_topic_status), "org/%s/dev/%s/status", IOTP_ORG_ID, IOTP_DEVICE_ID);
  (void)snprintf(s_topic_cmd, sizeof(s_topic_cmd), "org/%s/dev/%s/cmd", IOTP_ORG_ID, IOTP_DEVICE_ID);
  (void)snprintf(s_topic_ack, sizeof(s_topic_ack), "org/%s/dev/%s/cmd/ack", IOTP_ORG_ID, IOTP_DEVICE_ID);
  (void)snprintf(s_client_id, sizeof(s_client_id), "%s.%s", IOTP_ORG_ID, IOTP_DEVICE_ID);

  ESP_ERROR_CHECK(esp_netif_init());
  ESP_ERROR_CHECK(esp_event_loop_create_default());
  (void)esp_netif_create_default_wifi_sta();
  const wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
  ESP_ERROR_CHECK(esp_wifi_init(&init));
  ESP_ERROR_CHECK(esp_event_handler_instance_register(WIFI_EVENT, ESP_EVENT_ANY_ID, &wifi_event, NULL, NULL));
  ESP_ERROR_CHECK(esp_event_handler_instance_register(IP_EVENT, IP_EVENT_STA_GOT_IP, &wifi_event, NULL, NULL));
  wifi_config_t wc = { 0 };
  (void)strncpy((char *)wc.sta.ssid, IOTP_WIFI_SSID, sizeof(wc.sta.ssid) - 1U);
  (void)strncpy((char *)wc.sta.password, IOTP_WIFI_PASSWORD, sizeof(wc.sta.password) - 1U);
  wc.sta.threshold.authmode = WIFI_AUTH_WPA2_PSK;   /* never join an open network */
  ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
  ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wc));
  ESP_ERROR_CHECK(esp_wifi_start());

  esp_sntp_config_t sntp = ESP_NETIF_SNTP_DEFAULT_CONFIG(IOTP_SNTP_SERVER);
  ESP_ERROR_CHECK(esp_netif_sntp_init(&sntp));

  const esp_mqtt_client_config_t mc = {
    .broker.address.uri = IOTP_MQTT_URI,
    .credentials = {
      .username = IOTP_DEVICE_ID,
      .client_id = s_client_id,
      .authentication.password = IOTP_MQTT_PASSWORD,
    },
    .session = {
      .protocol_ver = MQTT_PROTOCOL_V_5,
      .keepalive = 30,
      .last_will = { .topic = s_topic_status, .msg = WILL, .msg_len = (int)(sizeof(WILL) - 1U), .qos = 1, .retain = 1 },
    },
    .buffer.size = 2048,
  };
  s_client = esp_mqtt_client_init(&mc);
  ESP_ERROR_CHECK((s_client != NULL) ? ESP_OK : ESP_FAIL);
  ESP_ERROR_CHECK(esp_mqtt_client_register_event(s_client, (esp_mqtt_event_id_t)ESP_EVENT_ANY_ID, mqtt_event, NULL));
  ESP_ERROR_CHECK(esp_mqtt_client_start(s_client));
}

bool net_clock_ok(void)
{
  return (int64_t)time(NULL) > CLOCK_VALID_AFTER_S;
}

int64_t net_now_ms(void)
{
  struct timeval tv;
  (void)gettimeofday(&tv, NULL);
  return ((int64_t)tv.tv_sec * 1000LL) + ((int64_t)tv.tv_usec / 1000LL);
}

bool net_mqtt_connected(void)
{
  return s_connected;
}

bool net_subscribe_commands(void)
{
  return esp_mqtt_client_subscribe(s_client, s_topic_cmd, 1) >= 0;
}

bool net_publish_telemetry(const char *payload, size_t len)
{
  return s_connected && (esp_mqtt_client_publish(s_client, s_topic_telemetry, payload, (int)len, 1, 0) >= 0);
}

bool net_publish_status(const char *payload, size_t len)
{
  return s_connected && (esp_mqtt_client_publish(s_client, s_topic_status, payload, (int)len, 1, 1) >= 0);
}

bool net_publish_ack(const net_command_t *cmd, const char *payload, size_t len)
{
  /* The broker only lets this device publish to its own ack topic, so a different response
   * topic is never used. Correlation data goes back unchanged (MQTT 5 request/response). */
  const char *topic = ((cmd->response_topic[0] != '\0') && (strcmp(cmd->response_topic, s_topic_ack) == 0)) ? cmd->response_topic
                                                                                                          : s_topic_ack;
  if (cmd->corr_len > 0U) {
    esp_mqtt5_publish_property_config_t prop = { 0 };
    prop.correlation_data = (const char *)cmd->corr;
    prop.correlation_data_len = (uint16_t)cmd->corr_len;
    (void)esp_mqtt5_client_set_publish_property(s_client, &prop);
  }
  return s_connected && (esp_mqtt_client_publish(s_client, topic, payload, (int)len, 1, 0) >= 0);
}
