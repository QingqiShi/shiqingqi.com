import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { meetings } from "../fund-schema.ts";
import { PlatformError } from "../platform-error.ts";
import type { Meeting } from "../types.ts";

/** Locks the meeting row until the transaction ends, so that its changes run one at a time. */
export async function lockMeeting(
  tx: FundDb,
  meetingId: string,
): Promise<Meeting> {
  const meeting = (
    await tx
      .select()
      .from(meetings)
      .where(eq(meetings.id, meetingId))
      .for("update")
  ).at(0);
  if (!meeting) {
    throw new PlatformError(
      404,
      "unknown_meeting",
      "There is no meeting with this id. Use the id that open_meeting returned.",
    );
  }
  return meeting;
}

export function notOpenMessage(meeting: Pick<Meeting, "date" | "status">) {
  switch (meeting.status) {
    case "interrupted":
      return `Work for ${meeting.date} was interrupted. Open ${meeting.date} again to resume it.`;
    case "closed":
      return `The day of ${meeting.date} has ended, and its decisions are final. Nothing more can be done in it.`;
    case "abandoned":
      return `Work for ${meeting.date} was abandoned when a later date opened. Work in the day that is open now.`;
    case "open":
      return `The day of ${meeting.date} is open.`;
  }
}

/** Locks the meeting row and refuses a meeting that is not open. */
export async function lockOpenMeeting(
  tx: FundDb,
  meetingId: string,
): Promise<Meeting> {
  const meeting = await lockMeeting(tx, meetingId);
  if (meeting.status !== "open") {
    throw new PlatformError(409, "meeting_not_open", notOpenMessage(meeting));
  }
  return meeting;
}
