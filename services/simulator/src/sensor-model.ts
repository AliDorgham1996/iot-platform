// Plausible indoor climate readings: a bounded random walk around a slow daily-like swing.
// Deterministic for a given seed so tests are repeatable.
// [impl REQ-SIM-002]

export const TEMPERATURE_RANGE = { min: 10, max: 40 } as const; // Cel
export const HUMIDITY_RANGE = { min: 20, max: 90 } as const; // %RH

export interface Reading {
  temperature: number;
  humidity: number;
}

/** Small, fast PRNG (mulberry32). Not for security. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
const round = (v: number, step: number): number => Math.round(v / step) * step;

export class SensorModel {
  private temperature = 23;
  private humidity = 55;
  private tick = 0;
  private readonly random: () => number;

  constructor(seed: number) {
    this.random = createRandom(seed);
  }

  next(): Reading {
    this.tick += 1;
    const swing = Math.sin(this.tick / 60) * 0.05; // slow drift up and down
    this.temperature = clamp(this.temperature + swing + (this.random() - 0.5) * 0.4, TEMPERATURE_RANGE.min, TEMPERATURE_RANGE.max);
    // Humidity moves loosely against temperature, as indoor air does.
    this.humidity = clamp(this.humidity - swing * 2 + (this.random() - 0.5) * 1.0, HUMIDITY_RANGE.min, HUMIDITY_RANGE.max);
    return {
      temperature: Number(round(this.temperature, 0.1).toFixed(1)),
      humidity: Number(round(this.humidity, 0.5).toFixed(1)),
    };
  }
}
