import { and, asc, eq, isNull, lte } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { reminders, seats } from "../fund-schema.ts";

export interface TeamReminder {
  id: string;
  /** The seat it is for. */
  seat: string;
  dueOn: string;
  /** True from its date on, until a seat cancels it. */
  due: boolean;
  body: string;
  setBy: string;
}

/**
 * The reminders of everyone on the team that no one has cancelled, by due
 * date; with `due`, only those due by `today`. A reminder for an analyst
 * who was let go is left out.
 */
export async function teamReminders(
  db: FundDb,
  { today, due = false }: { today: string; due?: boolean },
): Promise<TeamReminder[]> {
  const rows = await db
    .select({
      id: reminders.id,
      seat: reminders.seat,
      dueOn: reminders.dueOn,
      body: reminders.body,
      createdBy: reminders.createdBy,
    })
    .from(reminders)
    .innerJoin(seats, eq(seats.id, reminders.seat))
    .where(
      and(
        eq(reminders.status, "pending"),
        isNull(seats.dismissedAt),
        due ? lte(reminders.dueOn, today) : undefined,
      ),
    )
    .orderBy(asc(reminders.dueOn), asc(reminders.createdAt));
  return rows.map((row) => ({
    id: row.id,
    seat: row.seat,
    dueOn: row.dueOn,
    due: row.dueOn <= today,
    body: row.body,
    setBy: row.createdBy,
  }));
}
