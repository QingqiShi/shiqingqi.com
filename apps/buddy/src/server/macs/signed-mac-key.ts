import { makeSigner } from "@tuja/server-auth/make-signer";
import { z } from "zod";
import { PUBLIC_ID_PATTERN } from "../public-id-pattern.ts";

const currentMacKeySchema = z.strictObject({
  macId: z.string(),
  userId: z.uuid(),
  publicId: z.string().regex(PUBLIC_ID_PATTERN),
  publicKey: z.string(),
});

/** The keys in Redis that were signed before `machineId` became `macId` and `name` became `publicId` stay valid. */
const legacyMacKeySchema = z
  .strictObject({
    machineId: z.string(),
    userId: z.uuid(),
    name: z.string().regex(PUBLIC_ID_PATTERN),
    publicKey: z.string(),
  })
  .transform(({ machineId, userId, name, publicKey }) => ({
    macId: machineId,
    userId,
    publicId: name,
    publicKey,
  }));

const macKeySchema = z.union([currentMacKeySchema, legacyMacKeySchema]);

/** What the upload check knows of a connected Mac: its account and its Ed25519 public key. */
export type MacKey = z.infer<typeof macKeySchema>;

const signer = makeSigner({
  purpose: "buddy-mac-key-v1",
  schema: macKeySchema,
});

/** The HMAC of a Mac key in Redis, so that a write to Redis alone cannot connect a Mac. */
export const signedMacKey = {
  sign: (key: MacKey, secret: string): string => signer.sign(key, secret),

  /** The key, when `value` was signed with `secret` for this Mac. */
  verify(value: string, macId: string, secret: string): MacKey | null {
    const key = signer.verify(value, secret);
    return key?.macId === macId ? key : null;
  },
};
