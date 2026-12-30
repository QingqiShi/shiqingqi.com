import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, asc, eq, gt, isNull, lte, min, sql, type SQL } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { newYorkInstant } from "../market/new-york-instant.ts";
import { ServerError, requireText } from "../server-error.ts";
import { lastSessionStart } from "../team-sessions/last-session-start.ts";
import { PLANNED_START_WINDOW_MS } from "./planned-start-window-ms.ts";
import { plannedStarts } from "./planned-starts-schema.ts";
import { STARTING_MS } from "./request-start.ts";
import type { PlannedStart, ShownPlannedStart } from "./types.ts";
import type { WaitingStarts } from "./waiting-starts.ts";

const PLANNED_START = {
  id: plannedStarts.id,
  startAt: plannedStarts.startAt,
  reason: plannedStarts.reason,
};

/** A planned start as the agents read it, with its time as ISO 8601 in New York. */
export function plannedSession({ id, startAt, reason }: PlannedStart) {
  return { id, startAt: newYorkInstant(startAt), reason };
}

/** The planned starts that no one cancelled and that no team session has answered. A team session that began or resumed at or after `start_at` has answered it. */
async function unanswered(db: FundDb): Promise<SQL | undefined> {
  const lastStart = await lastSessionStart(db);
  return and(
    isNull(plannedStarts.cancelledAt),
    lastStart === null ? undefined : gt(plannedStarts.startAt, lastStart),
  );
}

/** The planned starts that the Mac can still take, now or later. */
async function waiting(db: FundDb, now: Date): Promise<SQL | undefined> {
  return and(
    await unanswered(db),
    isNull(plannedStarts.claimedAt),
    gt(
      plannedStarts.startAt,
      new Date(now.getTime() - PLANNED_START_WINDOW_MS),
    ),
  );
}

/** The planned starts that wait for the Mac, the earliest first. */
export async function waitingPlannedStarts(
  db: FundDb,
  now: Date,
): Promise<PlannedStart[]> {
  return db
    .select(PLANNED_START)
    .from(plannedStarts)
    .where(await waiting(db, now))
    .orderBy(asc(plannedStarts.startAt), asc(plannedStarts.id));
}

/**
 * Writes the time of the earliest waiting planned start to Redis. The time
 * there may be too early, which costs one query of the database, but never
 * too late, because the planned start would then never start. So a plan
 * calls this before its transaction commits, a claim after it, and a cancel
 * not at all. The lock keeps the write of a claim from landing after that of
 * a plan that the claim did not see.
 */
export async function saveNextPlannedStart(
  db: FundDb,
  copy: Pick<WaitingStarts, "saveNextPlanned">,
  now: Date,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(7366, 5)`);
    const [next] = await tx
      .select({ at: min(plannedStarts.startAt) })
      .from(plannedStarts)
      .where(await waiting(tx, now));
    await copy.saveNextPlanned(next.at);
  });
}

/** Plans a session that the Mac starts at `startAt`. When Redis cannot hold its time, nothing is planned. */
export async function planStart(
  db: FundDb,
  {
    startAt,
    reason,
    teamSessionId,
    copy,
    now,
  }: {
    startAt: Date;
    reason: string;
    teamSessionId: string;
    copy: Pick<WaitingStarts, "saveNextPlanned"> | null;
    now: Date;
  },
): Promise<PlannedStart> {
  const text = requireText(reason, "reason");
  if (startAt <= now) {
    throw new ServerError(
      400,
      "not_in_the_future",
      `startAt must be in the future: ${newYorkInstant(startAt)} is not after ${newYorkInstant(now)}, the time now.`,
    );
  }
  return runTransaction(db, async (tx) => {
    const [planned] = await tx
      .insert(plannedStarts)
      .values({ teamSessionId, startAt, reason: text, createdAt: now })
      .returning(PLANNED_START);
    if (copy === null) return planned;
    try {
      await saveNextPlannedStart(tx, copy, now);
    } catch (error) {
      console.error("Could not save the next planned start to Redis:", error);
      // The runner ends the team session on a status of 500 and sends a call again without end on one of 502 to 504, so the agent gets a denial.
      throw new ServerError(
        409,
        "not_planned",
        "The server could not save the time of this session, so it is not planned. Nothing else changed.",
      );
    }
    return planned;
  });
}

/** Cancels a planned start that waits for the Mac. Returns it, or null when none with this id waits. */
export async function cancelPlannedStart(
  db: FundDb,
  {
    id,
    by,
    now = new Date(),
  }: { id: string; by: "investor" | "pm"; now?: Date },
): Promise<PlannedStart | null> {
  const cancelled = await db
    .update(plannedStarts)
    .set({ cancelledAt: now, cancelledBy: by })
    .where(and(eq(plannedStarts.id, id), await waiting(db, now)))
    .returning(PLANNED_START);
  return cancelled.at(0) ?? null;
}

/** The Mac takes every planned start that is due, because one team session answers them all. Only one claim of each succeeds. */
export async function claimPlannedStarts(
  db: FundDb,
  { now = new Date() }: { now?: Date } = {},
): Promise<PlannedStart[]> {
  return db
    .update(plannedStarts)
    .set({ claimedAt: now })
    .where(and(lte(plannedStarts.startAt, now), await waiting(db, now)))
    .returning(PLANNED_START);
}

/** The planned starts whose time came between the last start of an earlier team session and `now`, the earliest first. */
export async function plannedSinceLastStart(
  db: FundDb,
  { teamSessionId, now }: { teamSessionId: string; now: Date },
): Promise<PlannedStart[]> {
  const lastStart = await lastSessionStart(db, { except: teamSessionId });
  return db
    .select(PLANNED_START)
    .from(plannedStarts)
    .where(
      and(
        isNull(plannedStarts.cancelledAt),
        lte(plannedStarts.startAt, now),
        lastStart === null ? undefined : gt(plannedStarts.startAt, lastStart),
      ),
    )
    .orderBy(asc(plannedStarts.startAt), asc(plannedStarts.id));
}

/** The planned starts that the investor cancelled after `since`, the earliest first. */
export async function plannedStartsInvestorCancelled(
  db: FundDb,
  since: Date | undefined,
): Promise<PlannedStart[]> {
  return db
    .select(PLANNED_START)
    .from(plannedStarts)
    .where(
      and(
        eq(plannedStarts.cancelledBy, "investor"),
        since === undefined ? undefined : gt(plannedStarts.cancelledAt, since),
      ),
    )
    .orderBy(asc(plannedStarts.startAt), asc(plannedStarts.id));
}

/** The planned starts that no team session has answered, the earliest first. */
export async function shownPlannedStarts(
  db: FundDb,
  now = new Date(),
): Promise<ShownPlannedStart[]> {
  const rows = await db
    .select({ ...PLANNED_START, claimedAt: plannedStarts.claimedAt })
    .from(plannedStarts)
    .where(await unanswered(db))
    .orderBy(asc(plannedStarts.startAt), asc(plannedStarts.id));
  return rows.map(({ claimedAt, ...planned }) => {
    if (claimedAt !== null) {
      const age = now.getTime() - claimedAt.getTime();
      const state = age < STARTING_MS ? "claimed" : "stalled";
      return { ...planned, state, claimedAt };
    }
    const late = now.getTime() - planned.startAt.getTime();
    return {
      ...planned,
      state:
        late < 0
          ? "planned"
          : late < PLANNED_START_WINDOW_MS
            ? "due"
            : "missed",
    };
  });
}
