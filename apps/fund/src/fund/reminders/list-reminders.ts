import { and, asc, eq, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { reminders } from "../fund-schema.ts";
import type { Reminder } from "../types.ts";

/** Reminders since the former team, ordered by due date: only pending ones, unless `status` asks for another status or for `all`. */
export async function listReminders(
  db: FundDb,
  {
    agent,
    status = "pending",
  }: { agent?: string; status?: Reminder["status"] | "all" } = {},
): Promise<Reminder[]> {
  const conditions: SQL[] = [eq(reminders.archived, false)];
  if (agent !== undefined) conditions.push(eq(reminders.agent, agent));
  if (status !== "all") conditions.push(eq(reminders.status, status));
  return db
    .select()
    .from(reminders)
    .where(and(...conditions))
    .orderBy(asc(reminders.dueOn), asc(reminders.createdAt));
}
