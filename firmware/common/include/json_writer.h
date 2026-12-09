/* Bounded JSON writer into a caller buffer. Once full it stops and reports overflow; it never
 * writes past cap. No allocation. [impl REQ-FW-006] */
#ifndef JSON_WRITER_H
#define JSON_WRITER_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef struct {
  char *buf;
  size_t cap;
  size_t len;
  bool overflow;
} json_writer_t;

void jw_init(json_writer_t *w, char *buf, size_t cap);
void jw_raw(json_writer_t *w, const char *text);
/* Quoted string; escapes quote, backslash and control characters. */
void jw_str(json_writer_t *w, const char *text);
void jw_u32(json_writer_t *w, uint32_t value);
/* Finite numbers only (callers check); written with up to 6 significant digits. */
void jw_num(json_writer_t *w, double value);
void jw_bool(json_writer_t *w, bool value);
/* Length of the finished text, or 0 on overflow. */
size_t jw_finish(json_writer_t *w);

#endif /* JSON_WRITER_H */
