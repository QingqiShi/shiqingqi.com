import { signedMacKey, type MacKey } from "../machines/signed-mac-key.ts";

/**
 * The key of a Mac that may act for `user`: one that `secret` signed for this
 * machine and that belongs to `user`. Null for any other case, which the
 * caller answers with its one 401.
 */
export function authenticateMachine({
  signedKey,
  secret,
  machine,
  user,
}: {
  signedKey: string | null | undefined;
  secret: string;
  machine: string;
  user: string;
}): MacKey | null {
  if (signedKey === null || signedKey === undefined) return null;
  const key = signedMacKey.verify(signedKey, machine, secret);
  return key?.name === user ? key : null;
}
