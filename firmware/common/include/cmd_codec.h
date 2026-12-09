/* Contract v1 codec: parses commands and builds telemetry, ack and status payloads.
 * Bounded buffers, no allocation (jsmn tokeniser). [impl REQ-FW-006] */
#ifndef CMD_CODEC_H
#define CMD_CODEC_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#include "channel.h"
#include "exec_ring.h"

#define CMD_NAME_MAX 65U   /* <target>.<verb>, 32 + 1 + 32 */
#define CMD_PARAM_MAX 32U
#define CMD_MAX_PAYLOAD 1024U

typedef enum {
  CMD_PARSE_OK = 0,
  CMD_PARSE_INVALID,     /* JSON, but breaks contract v1 (has_id tells if the id can be acked) */
  CMD_PARSE_UNREADABLE   /* not JSON or too big: nothing can be acknowledged */
} cmd_parse_t;

typedef struct {
  bool has_id;
  char id[CMD_ID_LEN + 1U];
  char name[CMD_NAME_MAX + 1U];
  size_t param_count;
  char param[CMD_PARAM_MAX + 1U];  /* first param key */
  channel_value_t value;           /* first param value; strings are valid = false */
  int64_t ts_ms;
} command_t;

cmd_parse_t cmd_parse(const char *payload, size_t len, command_t *out);

/* Builders return the payload length, or 0 if it did not fit. */
size_t cmd_build_ack(const char *id, ack_state_t state, const char *reason, int64_t now_ms, char *buf, size_t cap);
size_t cmd_build_status(bool online, bool clock_ok, int64_t now_ms, char *buf, size_t cap);

#endif /* CMD_CODEC_H */
