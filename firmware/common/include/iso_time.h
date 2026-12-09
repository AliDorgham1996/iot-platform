/* RFC 3339 UTC timestamps without the C library's time zone handling. [impl REQ-FW-004] */
#ifndef ISO_TIME_H
#define ISO_TIME_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* "YYYY-MM-DDTHH:MM:SS.mmmZ" plus NUL. */
#define ISO_TIME_LEN 25U

/* Writes epoch milliseconds as RFC 3339 UTC. Returns false if out is too small or the time is
 * before 1970 or after 9999. */
bool iso_time_format(int64_t epoch_ms, char *out, size_t cap);

/* Parses "YYYY-MM-DDTHH:MM:SS[.frac](Z|+HH:MM|-HH:MM)" of exactly len bytes. */
bool iso_time_parse(const char *s, size_t len, int64_t *epoch_ms);

#endif /* ISO_TIME_H */
