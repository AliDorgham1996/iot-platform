/* DHT11 single-wire driver (bit-banged, about 4 ms with interrupts off on this core). */
#ifndef DHT11_H
#define DHT11_H

#include <stdbool.h>
#include <stdint.h>

typedef struct {
  float temperature_c;
  float humidity_rh;
} dht11_reading_t;

bool dht11_read(int gpio, dht11_reading_t *out);

#endif /* DHT11_H */
