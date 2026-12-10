import { ipAddress } from "@vercel/functions";

/** The caller's IP address on Vercel, for rate limits. Outside Vercel the address is "local", so those requests share one rate-limit bucket. */
export function clientIp(request: Request): string {
  return ipAddress(request) ?? "local";
}
