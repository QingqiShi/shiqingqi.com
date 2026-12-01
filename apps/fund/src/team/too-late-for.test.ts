import { describe, expect, it } from "vitest";
import { beforeLocalTime, tooLateFor } from "./too-late-for.ts";

describe("tooLateFor", () => {
  it("starts a day in the morning of London, in winter and while only the US is on summer time", () => {
    expect(tooLateFor("2026-12-01", new Date("2026-12-01T11:30:00Z"))).toBe(
      null,
    );
    // 13:00 in London is 09:00 in New York from 8 to 28 March 2027.
    expect(tooLateFor("2027-03-15", new Date("2027-03-15T13:00:00Z"))).toBe(
      null,
    );
  });

  it("does not start a day once the market has opened", () => {
    expect(tooLateFor("2026-12-01", new Date("2026-12-01T14:30:00Z"))).toBe(
      "the market has opened",
    );
    expect(tooLateFor("2027-03-15", new Date("2027-03-15T13:30:00Z"))).toBe(
      "the market has opened",
    );
  });

  it("does not start a day when the Mac wakes on another day of New York", () => {
    // Monday's start, missed, runs when the Mac wakes at 02:00 on Tuesday in London.
    expect(tooLateFor("2026-11-30", new Date("2026-12-01T02:00:00Z"))).toBe(
      "the market has opened",
    );
    expect(tooLateFor("2026-11-30", new Date("2026-12-01T06:00:00Z"))).toBe(
      "it is 2026-12-01 in New York",
    );
  });
});

describe("beforeLocalTime", () => {
  it("holds back a start that the Mac slept through and that fires when it wakes early the next morning", () => {
    expect(beforeLocalTime("11:30", new Date(2026, 11, 1, 7, 0))).toBe(true);
    expect(beforeLocalTime("11:30", new Date(2026, 11, 1, 11, 30))).toBe(false);
    expect(beforeLocalTime("11:30", new Date(2026, 11, 1, 12, 10))).toBe(false);
  });
});
