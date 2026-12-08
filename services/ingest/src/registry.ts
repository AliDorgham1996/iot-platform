// Device registry lookup with a short cache. The org comes from the registry row, never from the payload.
// [impl REQ-INGEST-004]
export interface DeviceLookup {
  exists(orgId: string, deviceId: string): Promise<boolean>;
}

export class CachedRegistry implements DeviceLookup {
  private readonly cache = new Map<string, { known: boolean; until: number }>();

  constructor(
    private readonly query: (orgId: string, deviceId: string) => Promise<boolean>,
    private readonly ttlMs = 30_000,
    private readonly now: () => number = Date.now,
  ) {}

  async exists(orgId: string, deviceId: string): Promise<boolean> {
    const key = `${orgId}/${deviceId}`;
    const hit = this.cache.get(key);
    if (hit && hit.until > this.now()) return hit.known;
    const known = await this.query(orgId, deviceId);
    // Unknown devices are re-checked sooner, so a newly registered device starts quickly.
    this.cache.set(key, { known, until: this.now() + (known ? this.ttlMs : 5000) });
    if (this.cache.size > 10_000) this.cache.delete(this.cache.keys().next().value!);
    return known;
  }
}
