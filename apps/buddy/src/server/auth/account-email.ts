import { eq } from "drizzle-orm";
import { accounts } from "../db/schema.ts";
import type { BuddyDb } from "../db/types.ts";

/**
 * The email of the signed-in account, to show it to its owner. The email is
 * sign-in data that `buddy_app` cannot read, so this query runs as the owner
 * of the tables. Pass only the user id from the session.
 */
export async function accountEmail(
  db: BuddyDb,
  userId: string,
): Promise<string | null> {
  const rows = await db
    .select({ email: accounts.email })
    .from(accounts)
    .where(eq(accounts.id, userId))
    .limit(1);
  return rows.at(0)?.email ?? null;
}
