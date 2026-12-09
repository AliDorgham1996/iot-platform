/* Channel declaration and output value checks (ADR-0012). Portable, no allocation.
 * Same rules as device-types/src/catalog.ts checkOutputValue(). [impl REQ-FW-003] */
#ifndef CHANNEL_H
#define CHANNEL_H

#include <stdbool.h>
#include <stddef.h>

typedef enum {
  CH_ANALOG_IN = 0,
  CH_ANALOG_OUT,
  CH_DIGITAL_IN,
  CH_DIGITAL_OUT
} channel_kind_t;

typedef struct {
  const char *name;    /* contract v1 metric name */
  channel_kind_t kind;
  bool has_range;
  double min;
  double max;
  double step;         /* 0.0 = no step */
  bool has_default;    /* analogue outputs: start at def instead of min (REQ-DT-005) */
  double def;
  const char *command; /* outputs only, else NULL */
  const char *param;   /* outputs only, else NULL */
} channel_def_t;

/* One channel value. valid = false means "no reading" (for example a sensor read failed). */
typedef struct {
  bool valid;
  bool is_bool;
  bool b;
  double num;
} channel_value_t;

typedef enum {
  CHECK_OK = 0,
  CHECK_BAD_TYPE,
  CHECK_OUT_OF_RANGE,
  CHECK_OFF_STEP
} check_result_t;

bool channel_is_output(const channel_def_t *ch);

/* Is v an allowed absolute value for this output? Digital: boolean. Analogue: finite number
 * inside [min, max] and on the step (tolerance 1e-6 steps). */
check_result_t channel_check_output(const channel_def_t *ch, const channel_value_t *v);

/* Ack reason for a failed check ("bad_params" for a wrong type, as the simulator does). */
const char *channel_check_reason(check_result_t r);

/* Index of the output channel that a command name drives, or -1. */
int channel_for_command(const channel_def_t *table, size_t count, const char *command);

/* Safe value an output takes after boot: off / min (ADR-0006, fail-safe default). */
channel_value_t channel_safe_default(const channel_def_t *ch);

#endif /* CHANNEL_H */
