import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { seats } from "../fund-schema.ts";
import { lockOpenMeeting } from "../meetings/lock-meeting.ts";
import { PlatformError, requireText } from "../platform-error.ts";
import { appendToRecord } from "../record/append-to-record.ts";
import { MAX_ANALYSTS } from "../runner/runner-tool-inputs.ts";
import type { Seat } from "../types.ts";
import { analystId } from "./analyst-id.ts";
import { noLongerWithFund } from "./load-team.ts";
import { requireRole } from "./require-role.ts";

/**
 * The portfolio manager hires an analyst: a new seat with an id that the
 * platform makes from the name, and the brief the portfolio manager wrote.
 * The hire is an entry of the meeting's record (`hired`, from the
 * portfolio manager to the analyst, with the brief as its body). The team
 * has `MAX_ANALYSTS` analysts at most; one let go makes room.
 */
export async function hireAnalyst(
  db: FundDb,
  {
    pm,
    meetingId,
    name,
    brief,
    now = new Date(),
  }: {
    pm: Pick<Seat, "id" | "role">;
    meetingId: string;
    name: string;
    brief: string;
    now?: Date;
  },
): Promise<{ seat: Pick<Seat, "id" | "role" | "name" | "brief"> }> {
  requireRole(pm, "pm", "hire an analyst");
  const given = requireText(name, "name");
  if (/[\r\n]/.test(given)) {
    throw new PlatformError(
      400,
      "invalid_name",
      "Put the analyst's name on one line.",
    );
  }
  const text = requireText(brief, "brief");
  return runTransaction(db, async (tx) => {
    await lockOpenMeeting(tx, meetingId);
    const all = await tx
      .select({
        id: seats.id,
        role: seats.role,
        dismissedAt: seats.dismissedAt,
      })
      .from(seats);
    const onTeam = all.filter(
      (row) => row.role === "analyst" && row.dismissedAt === null,
    );
    if (onTeam.length >= MAX_ANALYSTS) {
      throw new PlatformError(
        409,
        "team_full",
        `The team already has ${String(MAX_ANALYSTS)} analysts, the most the fund carries. Let one go before you hire another.`,
      );
    }
    const taken = new Set(all.map((row) => row.id));
    const seat = {
      id: analystId(given, taken),
      role: "analyst",
      name: given,
      brief: text,
    };
    await tx.insert(seats).values({ ...seat, createdAt: now, updatedAt: now });
    await appendToRecord(tx, meetingId, {
      seat: pm.id,
      kind: "hired",
      toSeats: [seat.id],
      body: text,
    });
    return { seat };
  });
}

/**
 * The portfolio manager lets an analyst go, at once. Nothing of theirs is
 * deleted: the seat keeps its row, with `dismissedAt`, and its files,
 * entries and orders stay. The dismissal is an entry of the meeting's
 * record (`dismissed`, with the reason as its body).
 */
export async function dismissAnalyst(
  db: FundDb,
  {
    pm,
    meetingId,
    analyst,
    reason,
    now = new Date(),
  }: {
    pm: Pick<Seat, "id" | "role">;
    meetingId: string;
    analyst: string;
    reason: string;
    now?: Date;
  },
): Promise<{ seat: Pick<Seat, "id" | "name"> }> {
  requireRole(pm, "pm", "let an analyst go");
  const text = requireText(reason, "reason");
  return runTransaction(db, async (tx) => {
    await lockOpenMeeting(tx, meetingId);
    const seat = (
      await tx
        .select()
        .from(seats)
        .where(and(eq(seats.id, analyst.trim()), eq(seats.role, "analyst")))
        .for("update")
    ).at(0);
    if (seat === undefined) {
      const onTeam = (
        await tx.select().from(seats).where(eq(seats.role, "analyst"))
      ).filter((row) => row.dismissedAt === null);
      throw new PlatformError(
        404,
        "unknown_seat",
        onTeam.length === 0
          ? `There is no analyst with the id ${analyst}, and the team has no analysts.`
          : `There is no analyst with the id ${analyst}. The analysts on the team: ${onTeam.map((row) => `${row.id} (${row.name})`).join(", ")}.`,
      );
    }
    if (seat.dismissedAt !== null) {
      throw new PlatformError(
        409,
        "seat_dismissed",
        noLongerWithFund(seat.name),
      );
    }
    await tx
      .update(seats)
      .set({ dismissedAt: now, updatedAt: now })
      .where(eq(seats.id, seat.id));
    await appendToRecord(tx, meetingId, {
      seat: pm.id,
      kind: "dismissed",
      toSeats: [seat.id],
      body: text,
    });
    return { seat: { id: seat.id, name: seat.name } };
  });
}
