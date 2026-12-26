import { randomUUID } from "node:crypto";
import { users } from "../auth-schema.ts";
import type { AgentsDb } from "../types.ts";

/** The user that `agents:session` signs in as on a fresh local database. */
export const DEV_USER_EMAIL = "user@agents.localhost";

/** Adds the dev user when the database has no user yet. True when it added one. */
export async function seedDevUser(db: AgentsDb): Promise<boolean> {
  const existing = await db.select({ id: users.id }).from(users).limit(1);
  if (existing.length > 0) return false;
  await db
    .insert(users)
    .values({ id: randomUUID(), email: DEV_USER_EMAIL })
    .onConflictDoNothing();
  return true;
}
