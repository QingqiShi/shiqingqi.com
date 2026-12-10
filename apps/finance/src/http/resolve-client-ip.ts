/**
 * Returns the IP address that rate limiting counts a request against.
 *
 * It reads these headers in order and uses the first one that is set:
 *   1. `x-vercel-forwarded-for`. Vercel's edge sets it, and a client cannot
 *      forward it, so it is the most reliable source of the original IP.
 *   2. `x-forwarded-for`. Many proxies set it, but a client can fake it, so
 *      it is read only when the first header is missing.
 *   3. `"unknown"`. All requests without an IP share this one count, so a
 *      misconfigured deployment is still rate limited.
 *
 * Both headers hold a comma-separated list. The result is the first entry
 * that is not empty after trimming, which is the original client IP as the
 * proxy recorded it.
 */
export function resolveClientIp(headers: Headers): string {
  const candidates = [
    headers.get("x-vercel-forwarded-for"),
    headers.get("x-forwarded-for"),
  ];
  for (const value of candidates) {
    if (value === null) continue;
    for (const part of value.split(",")) {
      const trimmed = part.trim();
      if (trimmed.length > 0) return trimmed;
    }
  }
  return "unknown";
}
