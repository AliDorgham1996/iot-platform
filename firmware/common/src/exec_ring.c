/* [impl REQ-FW-005] */
#include "exec_ring.h"

#include <string.h>

static void copy_bounded(char *dst, size_t cap, const char *src)
{
  size_t i = 0U;
  if (src != NULL) {
    while (((i + 1U) < cap) && (src[i] != '\0')) {
      dst[i] = src[i];
      i++;
    }
  }
  dst[i] = '\0';
}

void exec_ring_init(exec_ring_t *ring)
{
  (void)memset(ring, 0, sizeof(*ring));
}

const exec_entry_t *exec_ring_find(const exec_ring_t *ring, const char *id)
{
  const exec_entry_t *found = NULL;
  for (size_t i = 0U; (i < ring->used) && (found == NULL); i++) {
    if (strcmp(ring->entries[i].id, id) == 0) {
      found = &ring->entries[i];
    }
  }
  return found;
}

void exec_ring_add(exec_ring_t *ring, const char *id, ack_state_t state, const char *reason)
{
  exec_entry_t *e = &ring->entries[ring->next];
  copy_bounded(e->id, sizeof(e->id), id);
  e->state = state;
  copy_bounded(e->reason, sizeof(e->reason), reason);
  ring->next = (ring->next + 1U) % EXEC_RING_SIZE;
  if (ring->used < EXEC_RING_SIZE) {
    ring->used++;
  }
}
