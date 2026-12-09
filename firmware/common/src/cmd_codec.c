/* [impl REQ-FW-006] */
#include "cmd_codec.h"

#include <errno.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>

#include "iso_time.h"
#include "json_writer.h"

#define JSMN_STATIC
#define JSMN_STRICT
#include "jsmn.h"

#define MAX_TOKENS 64
#define MAX_PARAMS 16
#define MAX_STRING_PARAM 64U
#define NUM_TEXT_MAX 31U

static size_t tok_len(const jsmntok_t *t)
{
  return (size_t)t->end - (size_t)t->start;
}

static bool tok_eq(const char *js, const jsmntok_t *t, const char *s)
{
  const size_t n = tok_len(t);
  return (t->type == JSMN_STRING) && (strlen(s) == n) && (strncmp(&js[t->start], s, n) == 0);
}

/* Index after the subtree that starts at i (iterative: no recursion). */
static int skip(const jsmntok_t *t, int i, int count)
{
  int pending = 1;
  int j = i;
  while ((pending > 0) && (j < count)) {
    pending += t[j].size;
    pending--;
    j++;
  }
  return j;
}

static bool is_lower_alpha(char c) { return (c >= 'a') && (c <= 'z'); }
static bool is_ident_char(char c) { return is_lower_alpha(c) || ((c >= '0') && (c <= '9')) || (c == '_'); }

/* ^[a-z][a-z0-9_]{0,31}$ */
static bool is_ident(const char *s, size_t len)
{
  bool ok = (len >= 1U) && (len <= 32U) && is_lower_alpha(s[0]);
  for (size_t i = 1U; ok && (i < len); i++) {
    ok = is_ident_char(s[i]);
  }
  return ok;
}

/* ^ident\.ident$ */
static bool is_command_name(const char *s, size_t len)
{
  size_t dot = len;
  for (size_t i = 0U; (i < len) && (dot == len); i++) {
    if (s[i] == '.') {
      dot = i;
    }
  }
  return (dot < len) && is_ident(s, dot) && is_ident(&s[dot + 1U], len - dot - 1U);
}

static bool cmd_is_uuid(const char *s, size_t len)
{
  bool ok = len == CMD_ID_LEN;
  for (size_t i = 0U; ok && (i < len); i++) {
    const char c = s[i];
    if ((i == 8U) || (i == 13U) || (i == 18U) || (i == 23U)) {
      ok = c == '-';
    } else {
      ok = ((c >= '0') && (c <= '9')) || ((c >= 'a') && (c <= 'f')) || ((c >= 'A') && (c <= 'F'));
    }
  }
  return ok;
}

static void copy_tok(const char *js, const jsmntok_t *t, char *dst, size_t cap)
{
  size_t n = tok_len(t);
  if (n >= cap) {
    n = cap - 1U;
  }
  (void)memcpy(dst, &js[t->start], n);
  dst[n] = '\0';
}

/* JSON primitive -> value. Strings and null are not valid output values. */
static bool parse_value(const char *js, const jsmntok_t *t, channel_value_t *v)
{
  const char *s = &js[t->start];
  const size_t n = tok_len(t);
  bool ok = true;

  v->valid = false;
  v->is_bool = false;
  v->b = false;
  v->num = 0.0;
  if ((t->type == JSMN_STRING) && (n <= MAX_STRING_PARAM)) {
    /* allowed by the contract, but never a valid output value */
  } else if ((t->type == JSMN_PRIMITIVE) && (n == 4U) && (strncmp(s, "true", 4U) == 0)) {
    v->valid = true;
    v->is_bool = true;
    v->b = true;
  } else if ((t->type == JSMN_PRIMITIVE) && (n == 5U) && (strncmp(s, "false", 5U) == 0)) {
    v->valid = true;
    v->is_bool = true;
  } else if ((t->type == JSMN_PRIMITIVE) && (n > 0U) && (n <= NUM_TEXT_MAX) && ((s[0] == '-') || ((s[0] >= '0') && (s[0] <= '9')))) {
    char tmp[NUM_TEXT_MAX + 1U];
    char *end = NULL;
    (void)memcpy(tmp, s, n);
    tmp[n] = '\0';
    errno = 0;
    v->num = strtod(tmp, &end);
    ok = (errno == 0) && (end == &tmp[n]) && (isfinite(v->num) != 0);
    v->valid = ok;
  } else {
    ok = false;   /* null, object, array or a too long string */
  }
  return ok;
}

static bool parse_params(const char *js, const jsmntok_t *t, int i, int count, command_t *out)
{
  bool ok = (t[i].type == JSMN_OBJECT) && (t[i].size <= MAX_PARAMS);
  int j = i + 1;

  out->param_count = ok ? (size_t)t[i].size : 0U;
  for (int k = 0; ok && (k < t[i].size); k++) {
    channel_value_t v;
    const jsmntok_t *key = &t[j];
    ok = ((j + 1) < count) && (key->type == JSMN_STRING) && is_ident(&js[key->start], tok_len(key)) &&
         parse_value(js, &t[j + 1], &v);
    if (ok && (k == 0)) {
      copy_tok(js, key, out->param, sizeof(out->param));
      out->value = v;
    }
    j += 2;
  }
  return ok;
}

cmd_parse_t cmd_parse(const char *payload, size_t len, command_t *out)
{
  jsmn_parser parser;
  jsmntok_t t[MAX_TOKENS];
  cmd_parse_t result = CMD_PARSE_UNREADABLE;

  (void)memset(out, 0, sizeof(*out));
  if ((payload != NULL) && (len > 0U) && (len <= CMD_MAX_PAYLOAD)) {
    jsmn_init(&parser);
    const int count = jsmn_parse(&parser, payload, len, t, MAX_TOKENS);
    if ((count > 0) && (t[0].type == JSMN_OBJECT) && (skip(t, 0, count) == count)) {
      bool ok = true;
      unsigned seen = 0U;   /* bit per required key: v, id, name, params, ts */
      int i = 1;
      for (int k = 0; (k < t[0].size) && (i < count); k++) {
        const jsmntok_t *key = &t[i];
        const jsmntok_t *val = &t[i + 1];
        const size_t vlen = tok_len(val);
        unsigned bit = 0U;
        if (tok_eq(payload, key, "v")) {
          bit = 1U;
          ok = ok && (val->type == JSMN_PRIMITIVE) && (vlen == 1U) && (payload[val->start] == '1');
        } else if (tok_eq(payload, key, "id")) {
          bit = 2U;
          if ((val->type == JSMN_STRING) && cmd_is_uuid(&payload[val->start], vlen)) {
            copy_tok(payload, val, out->id, sizeof(out->id));
            out->has_id = true;
          } else {
            ok = false;
          }
        } else if (tok_eq(payload, key, "name")) {
          bit = 4U;
          ok = ok && (val->type == JSMN_STRING) && is_command_name(&payload[val->start], vlen);
          if (ok) {
            copy_tok(payload, val, out->name, sizeof(out->name));
          }
        } else if (tok_eq(payload, key, "params")) {
          bit = 8U;
          ok = ok && parse_params(payload, t, i + 1, count, out);
        } else if (tok_eq(payload, key, "ts")) {
          bit = 16U;
          ok = ok && (val->type == JSMN_STRING) && iso_time_parse(&payload[val->start], vlen, &out->ts_ms);
        } else {
          ok = false;   /* additionalProperties: false */
        }
        if ((seen & bit) != 0U) {
          ok = false;   /* duplicate key */
        }
        seen |= bit;
        i = skip(t, i + 1, count);
      }
      result = (ok && (seen == 31U)) ? CMD_PARSE_OK : CMD_PARSE_INVALID;
    }
  }
  return result;
}

static const char *state_text(ack_state_t s)
{
  const char *text;
  if (s == ACK_SUCCEEDED) {
    text = "SUCCEEDED";
  } else if (s == ACK_FAILED) {
    text = "FAILED";
  } else {
    text = "REJECTED";
  }
  return text;
}

size_t cmd_build_ack(const char *id, ack_state_t state, const char *reason, int64_t now_ms, char *buf, size_t cap)
{
  json_writer_t w;
  char ts[ISO_TIME_LEN];
  size_t n = 0U;

  if (iso_time_format(now_ms, ts, sizeof(ts))) {
    jw_init(&w, buf, cap);
    jw_raw(&w, "{\"v\":1,\"id\":");
    jw_str(&w, id);
    jw_raw(&w, ",\"state\":");
    jw_str(&w, state_text(state));
    jw_raw(&w, ",\"ts\":");
    jw_str(&w, ts);
    if ((state != ACK_SUCCEEDED) && (reason != NULL) && (reason[0] != '\0')) {
      jw_raw(&w, ",\"reason\":");
      jw_str(&w, reason);
    }
    jw_raw(&w, "}");
    n = jw_finish(&w);
  }
  return n;
}

size_t cmd_build_status(bool online, bool clock_ok, int64_t now_ms, char *buf, size_t cap)
{
  json_writer_t w;
  char ts[ISO_TIME_LEN];

  jw_init(&w, buf, cap);
  jw_raw(&w, "{\"v\":1,\"online\":");
  jw_bool(&w, online);
  if (clock_ok && iso_time_format(now_ms, ts, sizeof(ts))) {
    jw_raw(&w, ",\"ts\":");
    jw_str(&w, ts);
  }
  jw_raw(&w, "}");
  return jw_finish(&w);
}
