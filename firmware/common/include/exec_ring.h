/* Ring of executed command ids and their final acks, so a redelivered command (QoS 1) is
 * answered again but never run twice (ADR-0004). Fixed size, no allocation. [impl REQ-FW-005] */
#ifndef EXEC_RING_H
#define EXEC_RING_H

#include <stdbool.h>
#include <stddef.h>

#define EXEC_RING_SIZE 32U
#define CMD_ID_LEN 36U          /* canonical UUID text */
#define ACK_REASON_MAX 32U

typedef enum {
  ACK_SUCCEEDED = 0,
  ACK_FAILED,
  ACK_REJECTED
} ack_state_t;

typedef struct {
  char id[CMD_ID_LEN + 1U];
  ack_state_t state;
  char reason[ACK_REASON_MAX + 1U];
} exec_entry_t;

typedef struct {
  exec_entry_t entries[EXEC_RING_SIZE];
  size_t next;
  size_t used;
} exec_ring_t;

void exec_ring_init(exec_ring_t *ring);
const exec_entry_t *exec_ring_find(const exec_ring_t *ring, const char *id);
/* Remembers a result; the oldest entry is dropped when the ring is full. */
void exec_ring_add(exec_ring_t *ring, const char *id, ack_state_t state, const char *reason);

#endif /* EXEC_RING_H */
