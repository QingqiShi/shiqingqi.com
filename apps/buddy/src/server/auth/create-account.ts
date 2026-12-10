import { randomBytes } from "node:crypto";
import { HttpError } from "@tuja/server-auth/http-error";
import { accounts } from "../db/schema.ts";
import type { BuddyDb } from "../db/types.ts";

const PUBLIC_ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const PUBLIC_ID_LENGTH = 8;
const PUBLIC_ID_ATTEMPTS = 5;

function generatePublicId() {
  // 256 is not a multiple of 36, so a plain modulo would favor some characters.
  const unbiasedLimit = 256 - (256 % PUBLIC_ID_ALPHABET.length);
  let publicId = "";
  while (publicId.length < PUBLIC_ID_LENGTH) {
    for (const byte of randomBytes(PUBLIC_ID_LENGTH)) {
      if (byte < unbiasedLimit && publicId.length < PUBLIC_ID_LENGTH) {
        publicId += PUBLIC_ID_ALPHABET[byte % PUBLIC_ID_ALPHABET.length];
      }
    }
  }
  return publicId;
}

/** Makes the account of a sign-up under a new random public id. */
export async function createAccount(
  tx: BuddyDb,
  { userId, email, now }: { userId: string; email: string; now: Date },
) {
  for (let attempt = 0; attempt < PUBLIC_ID_ATTEMPTS; attempt++) {
    const publicId = generatePublicId();
    const created = await tx
      .insert(accounts)
      .values({ id: userId, publicId, email, createdAt: now })
      .onConflictDoNothing()
      .returning({ id: accounts.id });
    if (created.length > 0) return {};
  }
  throw new HttpError(409, "email_registered");
}
