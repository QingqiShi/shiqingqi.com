import { makeSigner } from "@tuja/server-auth/make-signer";
import { z } from "zod";
import { ACCOUNT_NAME_PATTERN } from "../account-name-pattern.ts";

const macKeySchema = z.strictObject({
  machineId: z.string(),
  userId: z.uuid(),
  name: z.string().regex(ACCOUNT_NAME_PATTERN),
  publicKey: z.string(),
});

/** What the upload check knows of a connected Mac: its account and its Ed25519 public key. */
export type MacKey = z.infer<typeof macKeySchema>;

const signer = makeSigner({
  purpose: "buddy-mac-key-v1",
  schema: macKeySchema,
});

/** The HMAC of a Mac key in Redis, so that a write to Redis alone cannot connect a Mac. */
export const signedMacKey = {
  sign: (key: MacKey, secret: string): string => signer.sign(key, secret),

  /** The key, when `value` was signed with `secret` for this machine. */
  verify(value: string, machineId: string, secret: string): MacKey | null {
    const key = signer.verify(value, secret);
    return key?.machineId === machineId ? key : null;
  },
};
