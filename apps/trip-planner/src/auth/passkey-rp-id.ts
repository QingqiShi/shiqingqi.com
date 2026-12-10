/**
 * The WebAuthn relying party ID for a page at `hostname` is the host itself,
 * so the passkey picker does not list the passkeys of other apps under
 * qingqi.dev.
 */
export function passkeyRpId(hostname: string): string {
  return hostname;
}
