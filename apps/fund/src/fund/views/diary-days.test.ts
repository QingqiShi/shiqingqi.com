import { describe, expect, it } from "vitest";
import { diaryDays } from "./diary-days.ts";

const session = (id: string, openedAt: string) => ({
  id,
  openedAt: new Date(openedAt),
});
const note = (id: string, deliveredAt: string | null) => ({
  id,
  body: id,
  deliveredAt:
    deliveredAt === null ? null : new Date(deliveredAt).toISOString(),
});
const told = session("told", "2026-12-02T14:00:00Z");

describe("diaryDays", () => {
  it("puts the sessions of one New York day in one block, newest first, and marks the day that starts another month", () => {
    const days = diaryDays({
      told,
      sessions: [
        told,
        session("evening", "2026-12-01T02:00:00Z"),
        session("morning", "2026-11-30T14:00:00Z"),
        session("before", "2026-11-27T14:00:00Z"),
      ],
      notes: [],
    });
    expect(
      days.map(({ date, startsMonth, entries }) => [
        date,
        startsMonth,
        entries.map((entry) => entry.session?.id),
      ]),
    ).toEqual([
      ["2026-11-30", true, ["evening", "morning"]],
      ["2026-11-27", false, ["before"]],
    ]);
  });

  it("puts each note with the session that read it, also when the page tells that session elsewhere, and leaves out a note that waits", () => {
    const days = diaryDays({
      told,
      sessions: [told, session("before", "2026-11-27T14:00:00Z")],
      notes: [
        note("waits", null),
        note("read by the latest", "2026-12-02T14:00:00Z"),
        note("read before", "2026-11-27T14:00:00Z"),
      ],
    });
    expect(
      days.map(({ date, entries }) => [
        date,
        entries.map((entry) => [
          entry.session?.id ?? null,
          entry.notes.map(({ id }) => id),
        ]),
      ]),
    ).toEqual([
      ["2026-12-02", [[null, ["read by the latest"]]]],
      ["2026-11-27", [["before", ["read before"]]]],
    ]);
  });
});
