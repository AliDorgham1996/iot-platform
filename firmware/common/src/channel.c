/* [impl REQ-FW-003] */
#include "channel.h"

#include <math.h>
#include <string.h>

#define STEP_TOLERANCE 1e-6

bool channel_is_output(const channel_def_t *ch)
{
  return (ch->kind == CH_ANALOG_OUT) || (ch->kind == CH_DIGITAL_OUT);
}

check_result_t channel_check_output(const channel_def_t *ch, const channel_value_t *v)
{
  check_result_t result = CHECK_OK;

  const bool digital = ch->kind == CH_DIGITAL_OUT;
  const bool type_ok = v->valid && channel_is_output(ch) && (digital ? v->is_bool : ((!v->is_bool) && (isfinite(v->num) != 0)));

  if (!type_ok) {
    result = CHECK_BAD_TYPE;
  } else if (digital) {
    result = CHECK_OK;
  } else if ((!ch->has_range) || (v->num < ch->min) || (v->num > ch->max)) {
    result = CHECK_OUT_OF_RANGE;
  } else if (ch->step > 0.0) {
    const double steps = (v->num - ch->min) / ch->step;
    if (fabs(steps - round(steps)) > STEP_TOLERANCE) {
      result = CHECK_OFF_STEP;
    }
  } else {
    /* in range, no step declared */
  }
  return result;
}

const char *channel_check_reason(check_result_t r)
{
  const char *reason;

  switch (r) {
    case CHECK_OUT_OF_RANGE:
      reason = "out_of_range";
      break;
    case CHECK_OFF_STEP:
      reason = "off_step";
      break;
    case CHECK_OK:
      reason = "";
      break;
    case CHECK_BAD_TYPE:
    default:
      reason = "bad_params";
      break;
  }
  return reason;
}

int channel_for_command(const channel_def_t *table, size_t count, const char *command)
{
  int found = -1;

  for (size_t i = 0U; (i < count) && (found < 0); i++) {
    if (channel_is_output(&table[i]) && (table[i].command != NULL) && (strcmp(table[i].command, command) == 0)) {
      found = (int)i;
    }
  }
  return found;
}

channel_value_t channel_safe_default(const channel_def_t *ch)
{
  channel_value_t v = { true, false, false, 0.0 };

  if (ch->kind == CH_DIGITAL_OUT) {
    v.is_bool = true;
    v.b = false;
  } else {
    if (ch->has_default) {
      v.num = ch->def;
    } else if (ch->has_range) {
      v.num = ch->min;
    } else {
      v.num = 0.0;
    }
  }
  return v;
}
