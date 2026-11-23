/**
 * A time from a `yahoo-finance2` answer that was not validated: an ISO
 * instant stays as it is, and a number of seconds since the epoch becomes an
 * ISO instant. Any other value stays as the source gave it.
 */
export function instantAsGiven(value: unknown): unknown {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value * 1000).toISOString();
  }
  return value ?? null;
}
