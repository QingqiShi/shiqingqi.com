import type { FundDb } from "#src/db/types.ts";
import { appendToRecord, PLATFORM_SPEAKER } from "./append-to-record.ts";

/** A seat whose model session kept failing and was still down when its run ended, as the runner says. */
export interface UnsolvedSeat {
  seatId: string;
  reason: string;
}

/** Puts each seat that could not work on the record, addressed to that seat, with the runner's reason. */
export async function recordUnsolved(
  tx: FundDb,
  meetingId: string,
  unsolved: readonly UnsolvedSeat[],
): Promise<void> {
  for (const seat of unsolved) {
    await appendToRecord(tx, meetingId, {
      seat: PLATFORM_SPEAKER,
      kind: "unsolved",
      toSeats: [seat.seatId],
      body: seat.reason,
    });
  }
}

/**
 * The seats that could not work in the last run of a session: the
 * `unsolved` entries after the last time it carried on, because a seat
 * down in an earlier run may have worked after it. `entries` are in
 * record order.
 */
export function unsolvedAtEnd(
  entries: readonly {
    kind: string;
    toSeats: readonly string[];
    body: string;
  }[],
): UnsolvedSeat[] {
  const lastResume = entries.findLastIndex((entry) => entry.kind === "resumed");
  return entries
    .slice(lastResume + 1)
    .filter((entry) => entry.kind === "unsolved")
    .flatMap((entry) =>
      entry.toSeats.map((seatId) => ({ seatId, reason: entry.body })),
    );
}

/**
 * `unsolved` without the portfolio manager when the note that cut the
 * session off already gives its reason, so that the owner reads its
 * failure once. A seat that failed for the same reason stays, because the
 * note speaks only of the portfolio manager.
 */
export function unsolvedBesidesCutOffNote(
  unsolved: readonly UnsolvedSeat[],
  pmId: string | undefined,
  cutOffNote: string | null,
): UnsolvedSeat[] {
  return unsolved.filter(
    ({ seatId, reason }) =>
      seatId !== pmId || cutOffNote === null || !cutOffNote.includes(reason),
  );
}
