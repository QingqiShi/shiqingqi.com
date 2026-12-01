import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { reminders } from "../fund-schema.ts";
import { PlatformError, requireText } from "../platform-error.ts";
import type { Reminder } from "../types.ts";

/** Withdraws a reminder that is still pending. */
export async function cancelReminder(
  db: FundDb,
  { id, note }: { id: string; note: string },
): Promise<Reminder> {
  const closeNote = requireText(note, "note that says why");
  return runTransaction(db, async (tx) => {
    const reminder = (
      await tx
        .select()
        .from(reminders)
        .where(eq(reminders.id, id))
        .for("update")
    ).at(0);
    if (!reminder) {
      throw new PlatformError(
        404,
        "no_such_reminder",
        "There is no reminder with this id. get_status lists your pending reminders.",
      );
    }
    if (reminder.status !== "pending") {
      throw new PlatformError(
        409,
        "reminder_not_pending",
        `The reminder is already ${reminder.status}; only a pending reminder can be cancelled.`,
      );
    }
    const [row] = await tx
      .update(reminders)
      .set({ status: "cancelled", closeNote })
      .where(eq(reminders.id, id))
      .returning();
    return row;
  });
}
