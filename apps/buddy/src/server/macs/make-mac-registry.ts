import { eq, isNotNull } from "drizzle-orm";
import { asArchive } from "../db/as-archive.ts";
import { accounts, macs } from "../db/schema.ts";
import type { BuddyDb } from "../db/types.ts";
import { buddyKeys } from "../store/buddy-keys.ts";
import type { BuddyKv } from "../store/types.ts";
import { signedMacKey, type MacKey } from "./signed-mac-key.ts";

/**
 * The Redis copy of the accounts and their Macs. The upload and the public
 * read use it so that they never touch Postgres. Postgres stays the source of
 * truth: write Redis after each change there.
 */
export function makeMacRegistry({
  kv,
  secret,
}: {
  kv: BuddyKv;
  secret: string;
}) {
  /** A private page has no key, so that its read is the read of a public id that no account has. */
  async function setVisibility(account: {
    userId: string;
    publicId: string;
    isPublic: boolean;
  }) {
    if (account.isPublic) {
      await kv.set(buddyKeys.publicAccount(account.publicId), account.userId);
    } else {
      await kv.del(buddyKeys.publicAccount(account.publicId));
    }
  }

  async function connect(key: MacKey) {
    await Promise.all([
      kv.set(buddyKeys.macKey(key.macId), signedMacKey.sign(key, secret)),
      kv.addToSet(buddyKeys.accountMacs(key.publicId), [key.macId]),
    ]);
  }

  /**
   * A removed Mac's days stop counting. The Mac uploads its whole history
   * each time, so a Mac that connects again with a new Mac id would count its
   * days twice if the removed one still counted.
   */
  async function remove(mac: { macId: string; publicId: string }) {
    await kv.del(buddyKeys.macKey(mac.macId));
    await Promise.all([
      kv.removeFromSet(buddyKeys.accountMacs(mac.publicId), [mac.macId]),
      kv.del(buddyKeys.macSnapshot(mac.macId)),
    ]);
  }

  /**
   * Writes every account and Mac of Postgres to Redis again, so that a lost
   * Redis heals. It reads the removed Macs and the private accounts after it
   * wrote the connected Macs and the public accounts, so a removal or a page
   * made private that finishes while it runs still removes its keys.
   */
  async function syncFrom(db: BuddyDb) {
    const rows = await asArchive(db, (tx) =>
      tx
        .select({
          userId: accounts.id,
          publicId: accounts.publicId,
          isPublic: accounts.isPublic,
          macId: macs.macId,
          publicKey: macs.publicKey,
          revokedAt: macs.revokedAt,
        })
        .from(accounts)
        .leftJoin(macs, eq(macs.userId, accounts.id)),
    );
    const macIdsByPublicId = new Map<string, string[]>();
    const writes: Promise<unknown>[] = [];
    for (const row of rows) {
      const macIds = macIdsByPublicId.get(row.publicId) ?? [];
      if (!macIdsByPublicId.has(row.publicId)) {
        macIdsByPublicId.set(row.publicId, macIds);
        if (row.isPublic) writes.push(setVisibility(row));
      }
      if (
        row.macId === null ||
        row.publicKey === null ||
        row.revokedAt !== null
      ) {
        continue;
      }
      macIds.push(row.macId);
      writes.push(
        kv.set(
          buddyKeys.macKey(row.macId),
          signedMacKey.sign(
            {
              macId: row.macId,
              userId: row.userId,
              publicId: row.publicId,
              publicKey: row.publicKey,
            },
            secret,
          ),
        ),
      );
    }
    for (const [publicId, macIds] of macIdsByPublicId) {
      writes.push(kv.addToSet(buddyKeys.accountMacs(publicId), macIds));
    }
    await Promise.all(writes);

    const { removed, privateAccounts } = await asArchive(db, async (tx) => ({
      removed: await tx
        .select({ macId: macs.macId, publicId: accounts.publicId })
        .from(macs)
        .innerJoin(accounts, eq(accounts.id, macs.userId))
        .where(isNotNull(macs.revokedAt)),
      privateAccounts: await tx
        .select({ userId: accounts.id, publicId: accounts.publicId })
        .from(accounts)
        .where(eq(accounts.isPublic, false)),
    }));
    await Promise.all([
      kv.delMany([
        ...removed.flatMap((mac) => [
          buddyKeys.macKey(mac.macId),
          buddyKeys.macSnapshot(mac.macId),
        ]),
        ...privateAccounts.map((account) =>
          buddyKeys.publicAccount(account.publicId),
        ),
      ]),
      ...[...Map.groupBy(removed, (mac) => mac.publicId)].map(
        ([publicId, removedMacs]) =>
          kv.removeFromSet(
            buddyKeys.accountMacs(publicId),
            removedMacs.map((mac) => mac.macId),
          ),
      ),
    ]);
  }

  return { setVisibility, connect, remove, syncFrom };
}

export type MacRegistry = ReturnType<typeof makeMacRegistry>;
