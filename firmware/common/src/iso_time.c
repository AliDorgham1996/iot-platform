/* [impl REQ-FW-004] Civil-date arithmetic after H. Hinnant's public-domain algorithms. */
#include "iso_time.h"

#include <stdio.h>

#define MS_PER_DAY 86400000LL

static int64_t days_from_civil(int64_t y, int64_t m, int64_t d)
{
  const int64_t yy = (m <= 2) ? (y - 1) : y;
  const int64_t era = ((yy >= 0) ? yy : (yy - 399)) / 400;
  const int64_t yoe = yy - (era * 400);
  const int64_t mp = (m > 2) ? (m - 3) : (m + 9);
  const int64_t doy = (((153 * mp) + 2) / 5) + d - 1;
  const int64_t doe = (yoe * 365) + (yoe / 4) - (yoe / 100) + doy;
  return (era * 146097) + doe - 719468;
}

static void civil_from_days(int64_t z, int64_t *y, int64_t *m, int64_t *d)
{
  const int64_t zz = z + 719468;
  const int64_t era = ((zz >= 0) ? zz : (zz - 146096)) / 146097;
  const int64_t doe = zz - (era * 146097);
  const int64_t yoe = (doe - (doe / 1460) + (doe / 36524) - (doe / 146096)) / 365;
  const int64_t doy = doe - ((365 * yoe) + (yoe / 4) - (yoe / 100));
  const int64_t mp = ((5 * doy) + 2) / 153;
  *d = doy - (((153 * mp) + 2) / 5) + 1;
  *m = (mp < 10) ? (mp + 3) : (mp - 9);
  *y = yoe + (era * 400) + ((*m <= 2) ? 1 : 0);
}

bool iso_time_format(int64_t epoch_ms, char *out, size_t cap)
{
  bool ok = false;

  if ((out != NULL) && (cap >= ISO_TIME_LEN) && (epoch_ms >= 0)) {
    const int64_t days = epoch_ms / MS_PER_DAY;
    const int64_t rem = epoch_ms % MS_PER_DAY;
    int64_t y = 0;
    int64_t mo = 0;
    int64_t d = 0;
    civil_from_days(days, &y, &mo, &d);
    if (y <= 9999) {
      const int n = snprintf(out, cap, "%04d-%02d-%02dT%02d:%02d:%02d.%03dZ", (int)y, (int)mo, (int)d,
                             (int)(rem / 3600000), (int)((rem / 60000) % 60), (int)((rem / 1000) % 60), (int)(rem % 1000));
      ok = (n > 0) && ((size_t)n == (ISO_TIME_LEN - 1U));
    }
  }
  return ok;
}

/* Reads exactly n decimal digits at s[*pos]. */
static bool digits(const char *s, size_t len, size_t *pos, size_t n, int64_t *value)
{
  bool ok = (*pos + n) <= len;
  int64_t v = 0;

  for (size_t i = 0U; ok && (i < n); i++) {
    const char c = s[*pos + i];
    if ((c < '0') || (c > '9')) {
      ok = false;
    } else {
      v = (v * 10) + ((int64_t)c - (int64_t)'0');
    }
  }
  if (ok) {
    *pos += n;
    *value = v;
  }
  return ok;
}

static bool expect(const char *s, size_t len, size_t *pos, char c)
{
  const bool ok = (*pos < len) && ((s[*pos] == c) || ((c == 'T') && (s[*pos] == 't')));
  if (ok) {
    (*pos)++;
  }
  return ok;
}

bool iso_time_parse(const char *s, size_t len, int64_t *epoch_ms)
{
  size_t p = 0U;
  int64_t y = 0;
  int64_t mo = 0;
  int64_t d = 0;
  int64_t h = 0;
  int64_t mi = 0;
  int64_t sec = 0;
  int64_t ms = 0;
  int64_t offset_min = 0;
  bool ok = (s != NULL) && (epoch_ms != NULL) && (len <= 35U);

  ok = ok && digits(s, len, &p, 4U, &y) && expect(s, len, &p, '-') && digits(s, len, &p, 2U, &mo) &&
       expect(s, len, &p, '-') && digits(s, len, &p, 2U, &d) && expect(s, len, &p, 'T') &&
       digits(s, len, &p, 2U, &h) && expect(s, len, &p, ':') && digits(s, len, &p, 2U, &mi) &&
       expect(s, len, &p, ':') && digits(s, len, &p, 2U, &sec);
  if (ok && (p < len) && (s[p] == '.')) {
    int64_t scale = 100;
    size_t count = 0U;
    p++;
    while ((p < len) && (s[p] >= '0') && (s[p] <= '9') && (count < 9U)) {
      ms += ((int64_t)s[p] - (int64_t)'0') * scale;
      scale /= 10;
      p++;
      count++;
    }
    ok = count > 0U;
  }
  if (ok && (p < len) && ((s[p] == 'Z') || (s[p] == 'z'))) {
    p++;
  } else if (ok && (p < len) && ((s[p] == '+') || (s[p] == '-'))) {
    const int64_t sign = (s[p] == '-') ? (int64_t)-1 : (int64_t)1;
    int64_t oh = 0;
    int64_t om = 0;
    p++;
    ok = digits(s, len, &p, 2U, &oh) && expect(s, len, &p, ':') && digits(s, len, &p, 2U, &om) && (oh < 24) && (om < 60);
    offset_min = sign * ((oh * 60) + om);
  } else {
    ok = false;
  }
  ok = ok && (p == len) && (mo >= 1) && (mo <= 12) && (d >= 1) && (d <= 31) && (h < 24) && (mi < 60) && (sec <= 60);
  if (ok) {
    const int64_t days = days_from_civil(y, mo, d);
    *epoch_ms = (days * MS_PER_DAY) + ((((((h * 60) + mi) - offset_min) * 60) + sec) * 1000) + ms;
  }
  return ok;
}
