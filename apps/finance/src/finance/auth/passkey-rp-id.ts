/**
 * The WebAuthn relying party ID for a page at `hostname`. It is the host
 * itself, so the picker does not list passkeys of other apps under qingqi.dev.
 */
export function passkeyRpId(hostname: string): string {
  return hostname;
}
