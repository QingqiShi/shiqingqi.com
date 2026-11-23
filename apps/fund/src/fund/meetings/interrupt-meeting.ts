import { runTransaction } from "@tuja/server-db/run-transaction";
import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings } from "../fund-schema.ts";
import {
  appendToRecord,
  PLATFORM_SPEAKER,
} from "../record/append-to-record.ts";
import type { Meeting } from "../types.ts";
import { lockOpenMeeting } from "./lock-meeting.ts";

/**
 * Stops an open meeting: the orders the risk officer approved stay live,
 * and the proposals with no sign-off stay proposed. Opening the same date
 * again resumes it. `note` goes on the record.
 */
export async function interruptMeeting(
  db: FundDb,
  meetingId: string,
  note: string,
  { now = new Date() }: { now?: Date } = {},
): Promise<Pick<Meeting, "id" | "date" | "status">> {
  const reason = note.trim() === "" ? "Interrupted." : note.trim();
  return runTransaction(db, async (tx) => {
    await lockOpenMeeting(tx, meetingId);
    const [meeting] = await tx
      .update(meetings)
      .set({ status: "interrupted", updatedAt: now })
      .where(eq(meetings.id, meetingId))
      .returning();
    await appendToRecord(tx, meetingId, {
      seat: PLATFORM_SPEAKER,
      kind: "interrupted",
      body: reason,
    });
    return { id: meeting.id, date: meeting.date, status: meeting.status };
  });
}
