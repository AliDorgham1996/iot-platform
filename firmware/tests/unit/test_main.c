/* Host unit tests for the portable firmware layers (common/). Run: make -C firmware test.
 * Writes sample payloads to reports/fixtures/ for the contract check. */
#include <math.h>
#include <stdbool.h>
#include <stdint.h>

#include "harness.h"
#include "channel.h"
#include "cmd_codec.h"
#include "device_app.h"
#include "device_type_cfg.h"
#include "iso_time.h"
#include "json_writer.h"
#include "led_pwm.h"
#include "seg7.h"

int g_failures = 0;
int g_checks = 0;

/* 2026-12-09T12:00:00.000Z */
#define NOW_MS 1796817600000LL

typedef struct {
  int calls;
  size_t last_index;
  channel_value_t last;
} fake_port_t;

static void fake_apply(void *ctx, size_t index, const channel_value_t *v)
{
  fake_port_t *p = (fake_port_t *)ctx;
  p->calls++;
  p->last_index = index;
  p->last = *v;
}

static const char *g_fixture_dir = NULL;

static void write_fixture(const char *name, const char *text)
{
  if (g_fixture_dir != NULL) {
    char path[256];
    (void)snprintf(path, sizeof(path), "%s/%s.json", g_fixture_dir, name);
    FILE *f = fopen(path, "w");
    if (f != NULL) {
      (void)fputs(text, f);
      (void)fclose(f);
    }
  }
}

static size_t cmd(device_app_t *app, const char *id, const char *name, const char *params, int64_t ts_ms, char *ack,
                  size_t cap, bool *changed)
{
  char ts[ISO_TIME_LEN];
  char payload[512];
  (void)iso_time_format(ts_ms, ts, sizeof(ts));
  (void)snprintf(payload, sizeof(payload), "{\"v\":1,\"id\":\"%s\",\"name\":\"%s\",\"params\":%s,\"ts\":\"%s\"}", id,
                 name, params, ts);
  const app_cmd_result_t r = device_app_handle_command(app, payload, strlen(payload), NOW_MS, true, ack, cap);
  if (changed != NULL) {
    *changed = r.changed;
  }
  return r.ack_len;
}

/* [test REQ-FW-002] */
static void tst_fw_001_channel_table_from_device_type(void)
{
  (void)puts("TST-FW-001 channel table is generated from esp32-demo-node.json");
  CHECK_STR(DEVICE_TYPE_NAME, "esp32-demo-node");
  CHECK(DEVICE_TYPE_CHANNEL_COUNT == 5U);
  CHECK_STR(DEVICE_TYPE_CHANNELS[CH_IDX_TEMPERATURE].name, "temperature");
  CHECK_STR(DEVICE_TYPE_CHANNELS[CH_IDX_MOTION].name, "motion");
  CHECK(DEVICE_TYPE_CHANNELS[CH_IDX_LED_ON].kind == CH_DIGITAL_OUT);
  CHECK_STR(DEVICE_TYPE_CHANNELS[CH_IDX_LED_ON].command, "led.set");
  CHECK(DEVICE_TYPE_CHANNELS[CH_IDX_LED_BRIGHTNESS].max == 100.0);
  CHECK(DEVICE_TYPE_CHANNELS[CH_IDX_LED_BRIGHTNESS].step == 1.0);
}

/* [test REQ-FW-007] */
static void tst_fw_002_safe_defaults_on_boot(void)
{
  device_app_t app;
  fake_port_t port = { 0 };
  (void)puts("TST-FW-002 outputs start off / at min (or a declared harmless default) after boot and are applied");
  CHECK(device_app_init(&app, DEVICE_TYPE_CHANNELS, DEVICE_TYPE_CHANNEL_COUNT, 7U, "0.1.0", fake_apply, &port));
  CHECK(port.calls == 2);
  CHECK(device_app_output(&app, CH_IDX_LED_ON)->is_bool && !device_app_output(&app, CH_IDX_LED_ON)->b);
  /* Brightness starts at its declared default (100 %), harmless because led_on starts off. */
  CHECK(device_app_output(&app, CH_IDX_LED_BRIGHTNESS)->num == 100.0);
  CHECK(!device_app_init(&app, DEVICE_TYPE_CHANNELS, 0U, 7U, "0.1.0", fake_apply, &port));
}

/* [test REQ-FW-001] */
static void tst_fw_003_command_round_trip(void)
{
  device_app_t app;
  fake_port_t port = { 0 };
  char ack[256];
  bool changed = false;
  (void)puts("TST-FW-003 led.set and brightness.set run once and are acked SUCCEEDED");
  (void)device_app_init(&app, DEVICE_TYPE_CHANNELS, DEVICE_TYPE_CHANNEL_COUNT, 1U, "0.1.0", fake_apply, &port);
  port.calls = 0;
  CHECK(cmd(&app, "11111111-1111-4111-8111-111111111111", "led.set", "{\"on\":true}", NOW_MS - 500, ack, sizeof(ack),
            &changed) > 0U);
  CHECK_CONTAINS(ack, "\"state\":\"SUCCEEDED\"");
  CHECK_CONTAINS(ack, "\"id\":\"11111111-1111-4111-8111-111111111111\"");
  CHECK(strstr(ack, "reason") == NULL);
  CHECK(changed && (port.calls == 1) && (port.last_index == CH_IDX_LED_ON) && port.last.b);
  write_fixture("ack-succeeded", ack);

  CHECK(cmd(&app, "22222222-2222-4222-8222-222222222222", "brightness.set", "{\"value\":42}", NOW_MS, ack, sizeof(ack),
            &changed) > 0U);
  CHECK_CONTAINS(ack, "SUCCEEDED");
  CHECK((port.last_index == CH_IDX_LED_BRIGHTNESS) && (port.last.num == 42.0));

  /* Same value again: succeeds, but nothing changed. */
  CHECK(cmd(&app, "33333333-3333-4333-8333-333333333333", "led.set", "{\"on\":true}", NOW_MS, ack, sizeof(ack),
            &changed) > 0U);
  CHECK(!changed);
}

/* [test REQ-FW-003] */
static void tst_fw_004_range_step_and_type_checks(void)
{
  device_app_t app;
  fake_port_t port = { 0 };
  char ack[256];
  (void)puts("TST-FW-004 out-of-range, off-step, wrong type, unknown command and wrong param are REJECTED");
  (void)device_app_init(&app, DEVICE_TYPE_CHANNELS, DEVICE_TYPE_CHANNEL_COUNT, 1U, "0.1.0", fake_apply, &port);
  port.calls = 0;

  (void)cmd(&app, "a0000000-0000-4000-8000-000000000001", "brightness.set", "{\"value\":101}", NOW_MS, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "\"state\":\"REJECTED\"");
  CHECK_CONTAINS(ack, "\"reason\":\"out_of_range\"");
  write_fixture("ack-rejected", ack);
  (void)cmd(&app, "a0000000-0000-4000-8000-000000000002", "brightness.set", "{\"value\":-1}", NOW_MS, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "out_of_range");
  (void)cmd(&app, "a0000000-0000-4000-8000-000000000003", "brightness.set", "{\"value\":42.5}", NOW_MS, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "off_step");
  (void)cmd(&app, "a0000000-0000-4000-8000-000000000004", "brightness.set", "{\"value\":\"50\"}", NOW_MS, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "bad_params");
  (void)cmd(&app, "a0000000-0000-4000-8000-000000000005", "led.set", "{\"on\":1}", NOW_MS, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "bad_params");
  (void)cmd(&app, "a0000000-0000-4000-8000-000000000006", "led.toggle", "{}", NOW_MS, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "unknown_command");
  (void)cmd(&app, "a0000000-0000-4000-8000-000000000007", "led.set", "{\"value\":true}", NOW_MS, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "bad_params");
  (void)cmd(&app, "a0000000-0000-4000-8000-000000000008", "led.set", "{\"on\":true,\"x\":1}", NOW_MS, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "bad_params");
  (void)cmd(&app, "a0000000-0000-4000-8000-000000000009", "led.set", "{\"on\":null}", NOW_MS, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "invalid_command");
  CHECK(port.calls == 0);
  CHECK(device_app_output(&app, CH_IDX_LED_BRIGHTNESS)->num == 100.0);
}

/* [test REQ-FW-005] */
static void tst_fw_005_redelivery_expiry_and_unackable(void)
{
  device_app_t app;
  fake_port_t port = { 0 };
  char ack[256];
  char ack2[256];
  (void)puts("TST-FW-005 a redelivered id runs once; old, malformed or clock-less commands are handled safely");
  (void)device_app_init(&app, DEVICE_TYPE_CHANNELS, DEVICE_TYPE_CHANNEL_COUNT, 1U, "0.1.0", fake_apply, &port);
  port.calls = 0;

  (void)cmd(&app, "b0000000-0000-4000-8000-000000000001", "led.set", "{\"on\":true}", NOW_MS, ack, sizeof(ack), NULL);
  (void)cmd(&app, "b0000000-0000-4000-8000-000000000001", "led.set", "{\"on\":true}", NOW_MS, ack2, sizeof(ack2), NULL);
  CHECK(port.calls == 1);
  CHECK_CONTAINS(ack2, "SUCCEEDED");

  (void)cmd(&app, "b0000000-0000-4000-8000-000000000002", "led.set", "{\"on\":false}", NOW_MS - 61000, ack, sizeof(ack), NULL);
  CHECK_CONTAINS(ack, "\"reason\":\"expired\"");
  CHECK(port.calls == 1);

  /* Extra top-level key: breaks the contract, but the id is valid, so it is acked REJECTED. */
  const char *extra = "{\"v\":1,\"id\":\"b0000000-0000-4000-8000-000000000003\",\"name\":\"led.set\",\"params\":{\"on\":true},"
                      "\"ts\":\"2026-12-09T12:00:00Z\",\"x\":1}";
  app_cmd_result_t r = device_app_handle_command(&app, extra, strlen(extra), NOW_MS, true, ack, sizeof(ack));
  CHECK((r.ack_len > 0U) && (strstr(ack, "invalid_command") != NULL));

  const char *wrong_v = "{\"v\":2,\"id\":\"b0000000-0000-4000-8000-000000000004\",\"name\":\"led.set\",\"params\":{\"on\":true},"
                        "\"ts\":\"2026-12-09T12:00:00Z\"}";
  r = device_app_handle_command(&app, wrong_v, strlen(wrong_v), NOW_MS, true, ack, sizeof(ack));
  CHECK((r.ack_len > 0U) && (strstr(ack, "invalid_command") != NULL));

  const char *missing = "{\"v\":1,\"id\":\"b0000000-0000-4000-8000-000000000005\",\"name\":\"led.set\",\"params\":{\"on\":true}}";
  r = device_app_handle_command(&app, missing, strlen(missing), NOW_MS, true, ack, sizeof(ack));
  CHECK((r.ack_len > 0U) && (strstr(ack, "invalid_command") != NULL));

  const char *garbage = "not json {";
  r = device_app_handle_command(&app, garbage, strlen(garbage), NOW_MS, true, ack, sizeof(ack));
  CHECK(r.ack_len == 0U);
  const char *bad_id = "{\"v\":1,\"id\":\"nope\",\"name\":\"led.set\",\"params\":{\"on\":true},\"ts\":\"2026-12-09T12:00:00Z\"}";
  r = device_app_handle_command(&app, bad_id, strlen(bad_id), NOW_MS, true, ack, sizeof(ack));
  CHECK(r.ack_len == 0U);

  const char *good = "{\"v\":1,\"id\":\"b0000000-0000-4000-8000-000000000006\",\"name\":\"led.set\",\"params\":{\"on\":false},"
                     "\"ts\":\"2026-12-09T12:00:00Z\"}";
  r = device_app_handle_command(&app, good, strlen(good), NOW_MS, false, ack, sizeof(ack));
  CHECK((r.ack_len == 0U) && (port.calls == 1));   /* no clock: no ack, no action */

  /* Ring is bounded: after EXEC_RING_SIZE newer ids the oldest is forgotten. */
  exec_ring_t ring;
  char id[CMD_ID_LEN + 1U];
  exec_ring_init(&ring);
  for (unsigned i = 0U; i <= EXEC_RING_SIZE; i++) {
    (void)snprintf(id, sizeof(id), "c0000000-0000-4000-8000-%012u", i);
    exec_ring_add(&ring, id, ACK_SUCCEEDED, "");
  }
  CHECK(exec_ring_find(&ring, "c0000000-0000-4000-8000-000000000000") == NULL);
  CHECK(exec_ring_find(&ring, "c0000000-0000-4000-8000-000000000001") != NULL);
  CHECK(ring.used == EXEC_RING_SIZE);
}

/* [test REQ-FW-004] */
static void tst_fw_006_time_format_and_parse(void)
{
  char ts[ISO_TIME_LEN];
  int64_t ms = 0;
  (void)puts("TST-FW-006 RFC 3339 UTC timestamps are written and read without the C time zone code");
  CHECK(iso_time_format(NOW_MS + 123, ts, sizeof(ts)));
  CHECK_STR(ts, "2026-12-09T12:00:00.123Z");
  CHECK(iso_time_format(0, ts, sizeof(ts)) && (strcmp(ts, "1970-01-01T00:00:00.000Z") == 0));
  CHECK(!iso_time_format(0, ts, 10U));
  CHECK(!iso_time_format(-1, ts, sizeof(ts)));
  CHECK(iso_time_parse("2026-12-09T12:00:00.123Z", 24U, &ms) && (ms == NOW_MS + 123));
  CHECK(iso_time_parse("2026-12-09T12:00:00Z", 20U, &ms) && (ms == NOW_MS));
  CHECK(iso_time_parse("2026-12-09T14:00:00+02:00", 25U, &ms) && (ms == NOW_MS));
  CHECK(iso_time_parse("2024-02-29T00:00:00.5Z", 22U, &ms) && (ms == 1709164800500LL));
  CHECK(!iso_time_parse("2026-13-09T12:00:00Z", 20U, &ms));
  CHECK(!iso_time_parse("2026-12-09 12:00:00", 19U, &ms));
  CHECK(!iso_time_parse("2026-12-09T12:00:00Zjunk", 24U, &ms));
}

/* [test REQ-FW-006] */
static void tst_fw_007_telemetry_and_status_payloads(void)
{
  device_app_t app;
  fake_port_t port = { 0 };
  char buf[APP_MAX_TELEMETRY_BYTES + 1U];
  channel_value_t inputs[DEVICE_TYPE_CHANNEL_COUNT] = { { 0 } };
  (void)puts("TST-FW-007 telemetry and status follow contract v1; failed readings are left out; buffers are bounded");
  (void)device_app_init(&app, DEVICE_TYPE_CHANNELS, DEVICE_TYPE_CHANNEL_COUNT, 3U, "0.1.0", fake_apply, &port);
  inputs[CH_IDX_TEMPERATURE] = (channel_value_t){ true, false, false, 23.0 };
  inputs[CH_IDX_HUMIDITY] = (channel_value_t){ true, false, false, 41.0 };
  inputs[CH_IDX_MOTION] = (channel_value_t){ true, true, true, 0.0 };

  size_t n = device_app_telemetry(&app, inputs, NOW_MS, true, buf, sizeof(buf));
  CHECK(n > 0U);
  CHECK_STR(buf, "{\"v\":1,\"ts\":\"2026-12-09T12:00:00.000Z\",\"seq\":0,\"boot\":3,\"fw\":\"0.1.0\",\"metrics\":"
                 "{\"temperature\":23,\"humidity\":41,\"motion\":true,\"led_on\":false,\"led_brightness\":100}}");
  write_fixture("telemetry", buf);

  /* DHT11 read failed: temperature and humidity are left out, seq goes on. No clock: no ts. */
  inputs[CH_IDX_TEMPERATURE].valid = false;
  inputs[CH_IDX_HUMIDITY].num = NAN;
  n = device_app_telemetry(&app, inputs, NOW_MS, false, buf, sizeof(buf));
  CHECK_STR(buf, "{\"v\":1,\"seq\":1,\"boot\":3,\"fw\":\"0.1.0\",\"metrics\":{\"motion\":true,\"led_on\":false,\"led_brightness\":100}}");
  write_fixture("telemetry-no-clock", buf);

  /* Too small a buffer: nothing is written past it and seq does not move. */
  char tiny[16];
  CHECK(device_app_telemetry(&app, inputs, NOW_MS, true, tiny, sizeof(tiny)) == 0U);
  CHECK(app.seq == 2U);

  CHECK(cmd_build_status(true, true, NOW_MS, buf, sizeof(buf)) > 0U);
  CHECK_STR(buf, "{\"v\":1,\"online\":true,\"ts\":\"2026-12-09T12:00:00.000Z\"}");
  write_fixture("status-online", buf);
  CHECK(cmd_build_status(false, false, 0, buf, sizeof(buf)) > 0U);
  CHECK_STR(buf, "{\"v\":1,\"online\":false}");
  write_fixture("status-will", buf);

  json_writer_t w;
  jw_init(&w, buf, sizeof(buf));
  jw_str(&w, "a\"b\\c\n");
  CHECK_STR(buf, "\"a\\\"b\\\\c\\u000a\"");
}

/* [test REQ-FW-010] */
static void tst_fw_008_seven_segment_view(void)
{
  seg7_frame_t f;
  const channel_value_t t = { true, false, false, 23.4 };
  const channel_value_t h = { true, false, false, 41.0 };
  const channel_value_t bad = { false, false, false, 0.0 };
  (void)puts("TST-FW-008 the BCD display alternates temperature and humidity (DP marks humidity)");
  seg7_render(&t, &h, 0U, &f);
  CHECK(f.digit[0].on && (f.digit[0].bcd == 2U) && f.digit[1].on && (f.digit[1].bcd == 3U) && !f.dp);
  seg7_render(&t, &h, SEG7_PHASE_MS, &f);
  CHECK((f.digit[0].bcd == 4U) && (f.digit[1].bcd == 1U) && f.dp);
  seg7_render(&t, &h, 2U * SEG7_PHASE_MS, &f);
  CHECK((f.digit[1].bcd == 3U) && !f.dp);
  seg7_number(&bad, &f);
  CHECK(!f.digit[0].on && !f.digit[1].on);
  const channel_value_t seven = { true, false, false, 7.0 };
  seg7_number(&seven, &f);
  CHECK(!f.digit[0].on && f.digit[1].on && (f.digit[1].bcd == 7U));
  const channel_value_t cold = { true, false, false, -4.0 };
  seg7_number(&cold, &f);
  CHECK(!f.digit[0].on && !f.digit[1].on);
  const channel_value_t hot = { true, false, false, 99.6 };
  seg7_number(&hot, &f);
  CHECK(!f.digit[0].on && !f.digit[1].on);
  const channel_value_t ninety_nine = { true, false, false, 99.4 };
  seg7_number(&ninety_nine, &f);
  CHECK((f.digit[0].bcd == 9U) && (f.digit[1].bcd == 9U));
}

/* [test REQ-FW-008] [test REQ-DT-005] */
static void tst_fw_009_led_duty(void)
{
  (void)puts("TST-FW-009 LED duty: off is 0 at any brightness; on follows brightness with gamma 2.2");
  CHECK(led_pwm_duty(false, 100.0, 1023U) == 0U);
  CHECK(led_pwm_duty(true, 100.0, 1023U) == 1023U);
  CHECK(led_pwm_duty(true, 0.0, 1023U) == 0U);
  CHECK(led_pwm_duty(true, 50.0, 1023U) == 223U);   /* 0.5^2.2 * 1023 */
  CHECK(led_pwm_duty(true, 10.0, 1023U) == 6U);
  CHECK(led_pwm_duty(true, 1.0, 1023U) == 1U);      /* never fully dark above 0 % */
  CHECK(led_pwm_duty(true, 150.0, 1023U) == 1023U);
  CHECK(led_pwm_duty(true, NAN, 1023U) == 0U);
  CHECK(led_pwm_duty(true, -5.0, 1023U) == 0U);
  CHECK(DEVICE_TYPE_CHANNELS[CH_IDX_LED_BRIGHTNESS].has_default && (DEVICE_TYPE_CHANNELS[CH_IDX_LED_BRIGHTNESS].def == 100.0));
}

int main(int argc, char **argv)
{
  g_fixture_dir = (argc > 1) ? argv[1] : NULL;
  tst_fw_001_channel_table_from_device_type();
  tst_fw_002_safe_defaults_on_boot();
  tst_fw_003_command_round_trip();
  tst_fw_004_range_step_and_type_checks();
  tst_fw_005_redelivery_expiry_and_unackable();
  tst_fw_006_time_format_and_parse();
  tst_fw_007_telemetry_and_status_payloads();
  tst_fw_008_seven_segment_view();
  tst_fw_009_led_duty();
  (void)printf("firmware unit tests: %d checks, %d failed\n", g_checks, g_failures);
  return (g_failures == 0) ? 0 : 1;
}
