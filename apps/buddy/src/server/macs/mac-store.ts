import { randomInt } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import { asViewer } from "../db/as-viewer.ts";
import { macs } from "../db/schema.ts";
import type { BuddyDb } from "../db/types.ts";

const ID_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

function newMacId() {
  let id = "mac-";
  for (let i = 0; i < 10; i++) id += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
  return id;
}

// A key that is connected already keeps its Mac id, so a second approval
// of the same Mac does not add a second Mac.
async function connect(
  db: BuddyDb,
  input: { userId: string; publicKey: string; name: string; now: Date },
): Promise<{ macId: string; name: string }> {
  return asViewer(db, input.userId, async (tx) => {
    const existing = (
      await tx
        .update(macs)
        .set({ name: input.name })
        .where(
          and(
            eq(macs.userId, input.userId),
            eq(macs.publicKey, input.publicKey),
            isNull(macs.revokedAt),
          ),
        )
        .returning({ macId: macs.macId, name: macs.name })
    ).at(0);
    if (existing) return existing;
    const [created] = await tx
      .insert(macs)
      .values({
        userId: input.userId,
        macId: newMacId(),
        publicKey: input.publicKey,
        name: input.name,
        createdAt: input.now,
      })
      .returning({ macId: macs.macId, name: macs.name });
    return created;
  });
}

function list(db: BuddyDb, userId: string) {
  return asViewer(db, userId, (tx) =>
    tx
      .select({
        macId: macs.macId,
        name: macs.name,
        createdAt: macs.createdAt,
      })
      .from(macs)
      .where(and(eq(macs.userId, userId), isNull(macs.revokedAt)))
      .orderBy(asc(macs.createdAt), asc(macs.macId)),
  );
}

// Also true for a Mac that was already removed, so that a retry
// after a failed Redis write succeeds.
async function revoke(
  db: BuddyDb,
  input: { userId: string; macId: string; now: Date },
): Promise<boolean> {
  const own = and(eq(macs.userId, input.userId), eq(macs.macId, input.macId));
  return asViewer(db, input.userId, async (tx) => {
    await tx
      .update(macs)
      .set({ revokedAt: input.now })
      .where(and(own, isNull(macs.revokedAt)));
    return (await tx.$count(macs, own)) > 0;
  });
}

/**
 * The signed-in user's own Macs, under row-level security. Write the change
 * to Redis after each one, with the Mac registry.
 */
export const macStore = { connect, list, revoke };
