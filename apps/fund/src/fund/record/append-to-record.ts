import { eq, max } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { recordEntries } from "../fund-schema.ts";
import type { RecordEntry } from "../types.ts";

/** The speaker of an entry that the platform writes. */
export const PLATFORM_SPEAKER = "platform";

export interface RecordLine {
  seat: string;
  kind: string;
  toSeats?: readonly string[];
  toEveryone?: boolean;
  body: string;
}

/**
 * Adds an entry at the end of a meeting's record. The caller holds the lock
 * on the meeting row, so that two entries never get one position.
 */
export async function appendToRecord(
  tx: FundDb,
  meetingId: string,
  line: RecordLine,
): Promise<RecordEntry> {
  const last = (
    await tx
      .select({ position: max(recordEntries.position) })
      .from(recordEntries)
      .where(eq(recordEntries.meetingId, meetingId))
  ).at(0);
  const [row] = await tx
    .insert(recordEntries)
    .values({
      meetingId,
      position: (last?.position ?? 0) + 1,
      seat: line.seat,
      kind: line.kind,
      toSeats: [...(line.toSeats ?? [])],
      toEveryone: line.toEveryone ?? false,
      body: line.body,
    })
    .returning();
  return row;
}
