import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { reminders } from "../fund-schema.ts";
import { lockMeeting } from "../meetings/lock-meeting.ts";
import { PlatformError, requireText } from "../platform-error.ts";
import { appendToRecord } from "../record/append-to-record.ts";
import { sayIn, type ReportLanguage } from "../trade-log/say-in.ts";
import type { Reminder } from "../types.ts";

/** The kind of the record entry that says which seat cancelled a reminder in a session. */
export const REMINDER_CANCELLED = "reminder_cancelled";

/**
 * Withdraws a reminder that is still pending. In a session (`by`), the
 * session's record says which seat cancelled it, with the reminder and the
 * reason, as the reminder itself does not.
 */
export async function cancelReminder(
  db: FundDb,
  {
    id,
    note,
    by,
  }: {
    id: string;
    note: string;
    by?: { seatId: string; meetingId: string; language: ReportLanguage };
  },
): Promise<Reminder> {
  const closeNote = requireText(note, "note that says why");
  return runTransaction(db, async (tx) => {
    if (by !== undefined) await lockMeeting(tx, by.meetingId);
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
    if (by !== undefined) {
      const say = sayIn(by.language);
      await appendToRecord(tx, by.meetingId, {
        seat: by.seatId,
        kind: REMINDER_CANCELLED,
        body: `${reminder.body}\n\n${say("Why", "原因")}: ${closeNote}`,
      });
    }
    return row;
  });
}
