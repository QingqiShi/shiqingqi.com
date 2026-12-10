import { signedMacKey, type MacKey } from "../macs/signed-mac-key.ts";

/**
 * The key of a Mac that may act for `publicId`: one that `secret` signed for
 * this Mac and that belongs to `publicId`. Null in every other case, and the
 * caller answers it with its single 401.
 */
export function authenticateMac({
  signedKey,
  secret,
  mac,
  publicId,
}: {
  signedKey: string | null | undefined;
  secret: string;
  mac: string;
  publicId: string;
}): MacKey | null {
  if (signedKey === null || signedKey === undefined) return null;
  const key = signedMacKey.verify(signedKey, mac, secret);
  return key?.publicId === publicId ? key : null;
}
