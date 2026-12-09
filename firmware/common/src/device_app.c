/* [impl REQ-FW-001] [impl REQ-FW-007] */
#include "device_app.h"

#include <math.h>
#include <string.h>

#include "iso_time.h"
#include "json_writer.h"

bool device_app_init(device_app_t *app, const channel_def_t *channels, size_t count, uint32_t boot, const char *fw,
                     app_apply_output_fn apply, void *apply_ctx)
{
  bool ok = (app != NULL) && (channels != NULL) && (count > 0U) && (count <= APP_MAX_CHANNELS) && (apply != NULL);

  if (ok) {
    (void)memset(app, 0, sizeof(*app));
    app->channels = channels;
    app->count = count;
    app->boot = boot;
    app->fw = fw;
    app->apply = apply;
    app->apply_ctx = apply_ctx;
    exec_ring_init(&app->ring);
    for (size_t i = 0U; i < count; i++) {
      if (channel_is_output(&channels[i])) {
        app->outputs[i] = channel_safe_default(&channels[i]);
        apply(apply_ctx, i, &app->outputs[i]);
      }
    }
  }
  return ok;
}

static bool same_value(const channel_value_t *a, const channel_value_t *b)
{
  bool same = a->is_bool == b->is_bool;
  if (same && a->is_bool) {
    same = a->b == b->b;
  } else if (same) {
    same = !((a->num < b->num) || (a->num > b->num));   /* exact equality without == on floats */
  } else {
    /* different types */
  }
  return same;
}

app_cmd_result_t device_app_handle_command(device_app_t *app, const char *payload, size_t len, int64_t now_ms,
                                           bool clock_ok, char *ack, size_t ack_cap)
{
  app_cmd_result_t r = { 0U, false };
  command_t cmd;
  const cmd_parse_t parsed = cmd_parse(payload, len, &cmd);

  if ((!clock_ok) || (parsed == CMD_PARSE_UNREADABLE) || (!cmd.has_id)) {
    /* cannot acknowledge: no time or no usable id; the command expires on the server */
  } else {
    const exec_entry_t *previous = exec_ring_find(&app->ring, cmd.id);
    if (previous != NULL) {
      /* Redelivery: same answer, no second run. */
      r.ack_len = cmd_build_ack(previous->id, previous->state, previous->reason, now_ms, ack, ack_cap);
    } else {
      ack_state_t state = ACK_REJECTED;
      const char *reason = "";
      if (parsed == CMD_PARSE_INVALID) {
        reason = "invalid_command";
      } else if ((now_ms - cmd.ts_ms) > APP_MAX_COMMAND_AGE_MS) {
        reason = "expired";
      } else {
        const int idx = channel_for_command(app->channels, app->count, cmd.name);
        if (idx < 0) {
          reason = "unknown_command";
        } else if ((cmd.param_count != 1U) || (strcmp(cmd.param, app->channels[idx].param) != 0)) {
          reason = "bad_params";
        } else {
          /* The device checks the range itself; it never trusts the cloud blindly (ADR-0006). */
          const check_result_t check = channel_check_output(&app->channels[idx], &cmd.value);
          if (check != CHECK_OK) {
            reason = channel_check_reason(check);
          } else {
            r.changed = !same_value(&app->outputs[idx], &cmd.value);
            app->outputs[idx] = cmd.value;
            app->apply(app->apply_ctx, (size_t)idx, &cmd.value);
            state = ACK_SUCCEEDED;
          }
        }
      }
      exec_ring_add(&app->ring, cmd.id, state, reason);
      r.ack_len = cmd_build_ack(cmd.id, state, reason, now_ms, ack, ack_cap);
    }
  }
  return r;
}

size_t device_app_telemetry(device_app_t *app, const channel_value_t *inputs, int64_t now_ms, bool clock_ok, char *buf,
                            size_t cap)
{
  json_writer_t w;
  char ts[ISO_TIME_LEN];
  size_t metrics = 0U;
  size_t n = 0U;

  jw_init(&w, buf, (cap > (APP_MAX_TELEMETRY_BYTES + 1U)) ? (APP_MAX_TELEMETRY_BYTES + 1U) : cap);
  jw_raw(&w, "{\"v\":1,");
  if (clock_ok && iso_time_format(now_ms, ts, sizeof(ts))) {
    jw_raw(&w, "\"ts\":");
    jw_str(&w, ts);
    jw_raw(&w, ",");
  }
  jw_raw(&w, "\"seq\":");
  jw_u32(&w, app->seq);
  jw_raw(&w, ",\"boot\":");
  jw_u32(&w, app->boot);
  jw_raw(&w, ",\"fw\":");
  jw_str(&w, app->fw);
  jw_raw(&w, ",\"metrics\":{");
  for (size_t i = 0U; i < app->count; i++) {
    const channel_value_t *v = channel_is_output(&app->channels[i]) ? &app->outputs[i] : &inputs[i];
    if (v->valid && (v->is_bool || (isfinite(v->num) != 0))) {
      if (metrics > 0U) {
        jw_raw(&w, ",");
      }
      jw_str(&w, app->channels[i].name);
      jw_raw(&w, ":");
      if (v->is_bool) {
        jw_bool(&w, v->b);
      } else {
        jw_num(&w, v->num);
      }
      metrics++;
    }
  }
  jw_raw(&w, "}}");
  if (metrics > 0U) {
    n = jw_finish(&w);
  }
  if (n > 0U) {
    app->seq++;   /* wraps at 2^32 like the contract allows */
  }
  return n;
}

const channel_value_t *device_app_output(const device_app_t *app, size_t index)
{
  return (index < app->count) ? &app->outputs[index] : NULL;
}
