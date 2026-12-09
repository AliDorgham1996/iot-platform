/* Application layer: device state, command handling and telemetry, independent of the chip.
 * The port calls these functions and does the I/O. [impl REQ-FW-001] */
#ifndef DEVICE_APP_H
#define DEVICE_APP_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "channel.h"
#include "cmd_codec.h"
#include "exec_ring.h"

#define APP_MAX_CHANNELS 32U
/* Commands older than this are refused even if the broker still delivers them (ADR-0004). */
#define APP_MAX_COMMAND_AGE_MS 60000
#define APP_MAX_TELEMETRY_BYTES 1024U

/* Set by the port: drives a real output. Called only with values that passed the checks. */
typedef void (*app_apply_output_fn)(void *ctx, size_t index, const channel_value_t *value);

typedef struct {
  const channel_def_t *channels;
  size_t count;
  channel_value_t outputs[APP_MAX_CHANNELS];  /* by channel index; only output channels used */
  uint32_t seq;
  uint32_t boot;
  const char *fw;
  exec_ring_t ring;
  app_apply_output_fn apply;
  void *apply_ctx;
} device_app_t;

typedef struct {
  size_t ack_len;   /* 0: nothing to publish */
  bool changed;     /* an output changed: report it at once */
} app_cmd_result_t;

/* Sets every output to its safe default (off / min) and applies it. Returns false on a bad
 * channel table (too many channels). [impl REQ-FW-007] */
bool device_app_init(device_app_t *app, const channel_def_t *channels, size_t count, uint32_t boot, const char *fw,
                     app_apply_output_fn apply, void *apply_ctx);

/* Runs one command from .../cmd. Without a set clock nothing is acknowledged (an ack needs a
 * time) and the command expires on the server. */
app_cmd_result_t device_app_handle_command(device_app_t *app, const char *payload, size_t len, int64_t now_ms,
                                           bool clock_ok, char *ack, size_t ack_cap);

/* Builds one telemetry message. inputs[] is indexed by channel; output channels are taken
 * from the app state. Invalid readings are left out. Returns 0 if nothing fits or no metric
 * is valid. Increments seq only on success. */
size_t device_app_telemetry(device_app_t *app, const channel_value_t *inputs, int64_t now_ms, bool clock_ok, char *buf,
                            size_t cap);

const channel_value_t *device_app_output(const device_app_t *app, size_t index);

#endif /* DEVICE_APP_H */
