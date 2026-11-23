import { runTransaction } from "@tuja/server-db/run-transaction";
import { inArray, isNull } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { seats } from "../fund-schema.ts";
import { lockOpenMeeting } from "../meetings/lock-meeting.ts";
import { PlatformError, requireText } from "../platform-error.ts";
import { noLongerWithFund } from "../seats/load-team.ts";
import type { RecordEntry, Seat } from "../types.ts";
import { appendToRecord } from "./append-to-record.ts";

/** Adds what a seat said to the record of an open meeting. An entry is never changed or removed. */
export async function addToRecord(
  db: FundDb,
  {
    meetingId,
    seat,
    kind,
    toSeats = [],
    toEveryone = false,
    body,
  }: {
    meetingId: string;
    seat: Pick<Seat, "id">;
    kind: string;
    toSeats?: readonly string[];
    toEveryone?: boolean;
    body: string;
  },
): Promise<RecordEntry> {
  const line = {
    seat: seat.id,
    kind: requireText(kind, "kind (such as statement, said or reply)"),
    toSeats,
    toEveryone,
    body: requireText(body, "body"),
  };
  return runTransaction(db, async (tx) => {
    await lockOpenMeeting(tx, meetingId);
    if (toSeats.length > 0) {
      const addressed = await tx
        .select()
        .from(seats)
        .where(inArray(seats.id, [...toSeats]));
      const gone = addressed.filter((row) => row.dismissedAt !== null);
      if (gone.length > 0) {
        throw new PlatformError(
          409,
          "seat_dismissed",
          gone.map((row) => noLongerWithFund(row.name)).join(" "),
        );
      }
      const known = new Set(addressed.map((row) => row.id));
      const unknown = toSeats.filter((id) => !known.has(id));
      if (unknown.length > 0) {
        const ids = (
          await tx
            .select({ id: seats.id })
            .from(seats)
            .where(isNull(seats.dismissedAt))
        ).map((row) => row.id);
        throw new PlatformError(
          404,
          "unknown_seat",
          `There is no team member with the id ${unknown.join(", ")}. The ids are: ${ids.join(", ")}.`,
        );
      }
    }
    return appendToRecord(tx, meetingId, line);
  });
}
