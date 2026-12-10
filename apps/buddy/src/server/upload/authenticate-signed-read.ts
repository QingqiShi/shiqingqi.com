import { buddyKeys } from "../store/buddy-keys.ts";
import type { BuddyKv } from "../store/types.ts";
import { authenticateMac } from "./authenticate-mac.ts";
import { MAX_CLOCK_SKEW_MS } from "./handle-upload.ts";
import {
  readReadHeaders,
  verifyReadSignature,
} from "./verify-upload-signature.ts";

export type SignedReadDeps = {
  kv: BuddyKv;
  secret: string;
  now: () => number;
};

/**
 * Checks a read of `publicId` that a connected Mac signed, and reads `extraKeys`
 * in the same MGET as the Mac's key. Returns the values of `extraKeys` and the
 * Mac, or null for any auth failure, and the caller answers that with its
 * single 401. A request whose time is outside the clock-skew window costs no
 * Redis command.
 */
export async function authenticateSignedRead(
  request: Request,
  publicId: string,
  { kv, secret, now }: SignedReadDeps,
  extraKeys: readonly string[] = [],
) {
  const signed = readReadHeaders(request.headers);
  if (!signed || Math.abs(now() - signed.at) > MAX_CLOCK_SKEW_MS) return null;
  const { mac, signature, at } = signed;
  const [signedKey, ...values] = await kv.getMany([
    buddyKeys.macKey(mac),
    ...extraKeys,
  ]);
  const key = authenticateMac({ signedKey, secret, mac, publicId });
  if (
    key === null ||
    !verifyReadSignature({
      publicId,
      mac,
      at,
      signature,
      publicKey: key.publicKey,
    })
  ) {
    return null;
  }
  return { mac, values };
}
