/* [impl REQ-FW-006] */
#include "json_writer.h"

#include <stdio.h>

static void put(json_writer_t *w, char c)
{
  if ((!w->overflow) && ((w->len + 1U) < w->cap)) {
    w->buf[w->len] = c;
    w->len++;
    w->buf[w->len] = '\0';
  } else {
    w->overflow = true;
  }
}

void jw_init(json_writer_t *w, char *buf, size_t cap)
{
  w->buf = buf;
  w->cap = cap;
  w->len = 0U;
  w->overflow = (buf == NULL) || (cap == 0U);
  if (!w->overflow) {
    buf[0] = '\0';
  }
}

void jw_raw(json_writer_t *w, const char *text)
{
  for (size_t i = 0U; (text[i] != '\0') && (!w->overflow); i++) {
    put(w, text[i]);
  }
}

void jw_str(json_writer_t *w, const char *text)
{
  static const char HEX[] = "0123456789abcdef";
  put(w, '"');
  for (size_t i = 0U; (text[i] != '\0') && (!w->overflow); i++) {
    const unsigned char c = (unsigned char)text[i];
    if ((c == (unsigned char)'"') || (c == (unsigned char)'\\')) {
      put(w, '\\');
      put(w, (char)c);
    } else if (c < 0x20U) {
      jw_raw(w, "\\u00");
      put(w, HEX[(c >> 4U) & 0x0FU]);
      put(w, HEX[c & 0x0FU]);
    } else {
      put(w, (char)c);
    }
  }
  put(w, '"');
}

void jw_u32(json_writer_t *w, uint32_t value)
{
  char tmp[12];
  (void)snprintf(tmp, sizeof(tmp), "%lu", (unsigned long)value);
  jw_raw(w, tmp);
}

void jw_num(json_writer_t *w, double value)
{
  char tmp[32];
  (void)snprintf(tmp, sizeof(tmp), "%.6g", value);
  jw_raw(w, tmp);
}

void jw_bool(json_writer_t *w, bool value)
{
  jw_raw(w, value ? "true" : "false");
}

size_t jw_finish(json_writer_t *w)
{
  return w->overflow ? 0U : w->len;
}
