import { describe, expect, it } from "vitest";
import { hasClearedToday } from "./use-day-cleared.ts";

const todo = (id: string, doneAt: string | null = null) => ({ id, doneAt });

const DONE_AT = "2026-11-02T10:00:00.000Z";

describe("hasClearedToday", () => {
  it("is true only when today empties because the user closed a to-do", () => {
    const last = todo("last");
    const closed = todo("last", DONE_AT);

    expect(hasClearedToday([last], [], [closed])).toBe(true);
    // The user moved it to another day, or deleted it.
    expect(hasClearedToday([last], [], [last])).toBe(false);
    expect(hasClearedToday([last], [], [])).toBe(false);
  });

  it("is false while today still has a to-do, and when today was empty before", () => {
    const closed = todo("closed", DONE_AT);
    const open = todo("open");

    expect(
      hasClearedToday([todo("closed"), open], [open], [closed, open]),
    ).toBe(false);
    expect(hasClearedToday([], [], [closed])).toBe(false);
  });
});
