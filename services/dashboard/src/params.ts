// Query parameter validation. Every input is checked, even on a localhost-only page (§6.2.5).
// [impl REQ-DASH-003]
import { SLUG_PATTERN } from '@iotp/contracts';

export class BadRequest extends Error {}

export function deviceParam(q: URLSearchParams): string {
  const d = q.get('device') ?? '';
  if (!SLUG_PATTERN.test(d)) throw new BadRequest('device must be a slug');
  return d;
}

export function minutesParam(q: URLSearchParams): number {
  const raw = q.get('minutes') ?? '60';
  const m = Number(raw);
  if (!Number.isInteger(m) || m < 1 || m > 1440) throw new BadRequest('minutes must be an integer from 1 to 1440');
  return m;
}

/** Bucket width so a chart never gets more than ~500 points per metric; at least 5 s. */
export function bucketSeconds(minutes: number): number {
  return Math.max(5, Math.ceil((minutes * 60) / 500));
}
