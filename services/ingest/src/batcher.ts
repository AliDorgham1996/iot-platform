// Bounded in-memory buffer that flushes by size or time. Oldest telemetry is dropped first when full;
// commands and alarms never pass through here (CLAUDE.md §6.3).
// [impl REQ-INGEST-003] [impl REQ-INGEST-005]
import type { TelemetryRow } from './decode.js';

export class Batcher {
  private rows: TelemetryRow[] = [];
  private timer: NodeJS.Timeout | undefined;
  private flushing = Promise.resolve();
  dropped = 0;

  constructor(
    private readonly flushFn: (rows: TelemetryRow[]) => Promise<void>,
    private readonly batchSize: number,
    private readonly flushMs: number,
    private readonly maxBuffered: number,
    private readonly onError: (err: unknown) => void = () => undefined,
  ) {}

  get size(): number {
    return this.rows.length;
  }

  add(rows: TelemetryRow[]): void {
    this.rows.push(...rows);
    const overflow = this.rows.length - this.maxBuffered;
    if (overflow > 0) {
      this.rows.splice(0, overflow);
      this.dropped += overflow;
    }
    if (this.rows.length >= this.batchSize) void this.flush();
    else this.timer ??= setTimeout(() => void this.flush(), this.flushMs);
  }

  /** Flushes everything buffered; calls are serialised so batches never overlap. */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.flushing = this.flushing.then(async () => {
      // Never rejects: a failed batch is re-queued and retried, so the chain stays usable.
      while (this.rows.length > 0) {
        const batch = this.rows.splice(0, this.batchSize);
        try {
          await this.flushFn(batch);
        } catch (err) {
          // Put the batch back (still bounded) and retry later with backoff.
          this.rows.unshift(...batch.slice(0, Math.max(0, this.maxBuffered - this.rows.length)));
          this.timer ??= setTimeout(() => void this.flush(), Math.max(this.flushMs, 1000));
          this.onError(err);
          return;
        }
      }
    });
    return this.flushing;
  }
}
