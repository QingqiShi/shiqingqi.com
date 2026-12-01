import type { FundDb } from "#src/db/types.ts";
import { reminders, seats } from "../fund-schema.ts";
import { PlatformError, requireDay, requireText } from "../platform-error.ts";
import { noLongerWithFund } from "../seats/load-team.ts";
import type { Reminder } from "../types.ts";

/**
 * Asks the platform to remind `seat` of `body` at the first meeting on or
 * after `dueOn`. A seat may remind itself or another seat.
 */
export async function setReminder(
  db: FundDb,
  {
    seat,
    dueOn,
    body,
    createdBy,
    meetingId = null,
  }: {
    seat: string;
    dueOn: string;
    body: string;
    createdBy: string;
    meetingId?: string | null;
  },
): Promise<Reminder> {
  requireDay(dueOn, "due date");
  const text = requireText(body, "body");
  const known = await db.select().from(seats);
  const target = known.find((row) => row.id === seat);
  if (target === undefined) {
    throw new PlatformError(
      404,
      "unknown_seat",
      `There is no team member with the id ${seat}. The ids are: ${known
        .filter((row) => row.dismissedAt === null)
        .map((row) => row.id)
        .join(", ")}.`,
    );
  }
  if (target.dismissedAt !== null) {
    throw new PlatformError(
      409,
      "seat_dismissed",
      noLongerWithFund(target.name),
    );
  }
  const [row] = await db
    .insert(reminders)
    .values({
      seat,
      dueOn,
      body: text,
      createdBy,
      createdInMeetingId: meetingId,
      status: "pending",
    })
    .returning();
  return row;
}
