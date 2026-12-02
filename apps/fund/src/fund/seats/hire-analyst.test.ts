import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { recordEntries, reminders, seats } from "../fund-schema.ts";
import { openMeeting } from "../meetings/open-meeting.ts";
import { addToRecord } from "../record/add-to-record.ts";
import { setReminder } from "../reminders/set-reminder.ts";
import { teamReminders } from "../reminders/team-reminders.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { FIRST_DAY, PM, readyFund, RISK } from "../testing/ready-fund.ts";
import { inNewYork } from "../testing/set-new-york-clock.ts";
import { dismissAnalyst, hireAnalyst } from "./hire-analyst.ts";

const NEXT_DAY = "2026-06-02";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
});

afterEach(async () => {
  await db.close();
});

const open = (date: string) =>
  openMeeting(db, {
    roster: [PM, RISK],
    provider: fakeMarketProvider(),
    now: inNewYork(date),
  });

describe("hiring and letting go", () => {
  it("only the portfolio manager may hire or let an analyst go", async () => {
    const { meeting } = await open(FIRST_DAY);
    await expect(
      hireAnalyst(db, {
        pm: RISK,
        meetingId: meeting.id,
        name: "Banks Analyst",
        brief: "Cover the banks.",
      }),
    ).rejects.toMatchObject({ code: "wrong_role" });
    const { seat } = await hireAnalyst(db, {
      pm: PM,
      meetingId: meeting.id,
      name: "Banks Analyst",
      brief: "Cover the banks.",
    });
    await expect(
      dismissAnalyst(db, {
        pm: seat,
        meetingId: meeting.id,
        analyst: seat.id,
        reason: "No.",
      }),
    ).rejects.toMatchObject({ code: "wrong_role" });
    expect((await open(FIRST_DAY)).team.map((member) => member.id)).toEqual([
      PM.id,
      RISK.id,
      seat.id,
    ]);
  });

  it("an analyst let go is off the next day's team, cannot be reached, and keeps everything it left", async () => {
    const { meeting } = await open(FIRST_DAY);
    const { seat } = await hireAnalyst(db, {
      pm: PM,
      meetingId: meeting.id,
      name: "Banks Analyst",
      brief: "Cover the banks.",
    });
    await addToRecord(db, {
      meetingId: meeting.id,
      seat,
      kind: "note",
      body: "Two ideas in my folder.",
    });
    await setReminder(db, {
      seat: seat.id,
      dueOn: NEXT_DAY,
      body: "Look at the stress test results.",
      createdBy: seat.id,
      meetingId: meeting.id,
    });
    await dismissAnalyst(db, {
      pm: PM,
      meetingId: meeting.id,
      analyst: seat.id,
      reason: "Banks are folded into financials.",
    });
    await expect(
      addToRecord(db, {
        meetingId: meeting.id,
        seat: PM,
        kind: "message",
        toSeats: [seat.id],
        body: "One more thing.",
      }),
    ).rejects.toMatchObject({ code: "seat_dismissed" });
    await expect(
      setReminder(db, {
        seat: seat.id,
        dueOn: NEXT_DAY,
        body: "Again.",
        createdBy: PM.id,
        meetingId: meeting.id,
      }),
    ).rejects.toMatchObject({ code: "seat_dismissed" });

    const next = await open(NEXT_DAY);
    expect(next.team.map((member) => member.id)).toEqual([PM.id, RISK.id]);
    expect(next.formerAnalysts).toEqual([{ id: seat.id, name: seat.name }]);
    expect(
      (await teamReminders(db, { today: NEXT_DAY })).map((r) => r.seat),
    ).not.toContain(seat.id);

    const [row] = await db.select().from(seats).where(eq(seats.id, seat.id));
    expect(row).toMatchObject({
      name: "Banks Analyst",
      brief: "Cover the banks.",
    });
    expect(row.dismissedAt).not.toBeNull();
    expect(
      (
        await db
          .select()
          .from(recordEntries)
          .where(eq(recordEntries.meetingId, meeting.id))
      )
        .filter((entry) => entry.seat !== "platform")
        .map((entry) => [entry.seat, entry.kind, entry.toSeats]),
    ).toEqual([
      [PM.id, "hired", [seat.id]],
      [seat.id, "note", []],
      [PM.id, "dismissed", [seat.id]],
    ]);
    expect(
      (
        await db.select().from(reminders).where(eq(reminders.seat, seat.id))
      ).map((reminder) => reminder.status),
    ).toEqual(["pending"]);

    const again = await hireAnalyst(db, {
      pm: PM,
      meetingId: next.meeting.id,
      name: "Banks Analyst",
      brief: "Cover the banks again.",
    });
    expect(again.seat.id).not.toBe(seat.id);
  });

  it("the team has six analysts at most, and one let go makes room", async () => {
    const { meeting } = await open(FIRST_DAY);
    const hire = (name: string) =>
      hireAnalyst(db, {
        pm: PM,
        meetingId: meeting.id,
        name,
        brief: "Cover it.",
      });
    const first = await hire("Analyst 1");
    for (const n of [2, 3, 4, 5, 6]) await hire(`Analyst ${String(n)}`);
    await expect(hire("One more")).rejects.toMatchObject({
      code: "team_full",
    });
    await dismissAnalyst(db, {
      pm: PM,
      meetingId: meeting.id,
      analyst: first.seat.id,
      reason: "Making room.",
    });
    await expect(hire("One more")).resolves.toBeDefined();
  });
});
