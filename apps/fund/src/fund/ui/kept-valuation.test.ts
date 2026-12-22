import { describe, expect, it } from "vitest";
import { valuationFor, type KeptValuation } from "./kept-valuation.ts";

const keptWith = (newestClose: string | null): KeptValuation => ({
  book: "book",
  fetchedAt: 0,
  live: {
    phase: "regular",
    at: "2026-06-05T15:00:00.000Z",
    nav: 100,
    cashWeightPct: 100,
    teamExpenses: 0,
    returnPct: 0,
    benchmark: null,
    benchmarkPct: null,
    benchmarkClose: null,
    positions: [],
    newestClose,
    finalised: 0,
  },
});

describe("the valuation kept on the device", () => {
  it("shows only on a page of the same book whose closes are not newer", () => {
    const kept = keptWith("2026-06-04");
    const page = { book: "book", newestClose: "2026-06-04" };
    expect(valuationFor(kept, page)).toBe(kept.live);
    expect(valuationFor(kept, { ...page, book: "after a fill" })).toBeNull();
    expect(
      valuationFor(kept, { ...page, newestClose: "2026-06-05" }),
    ).toBeNull();
  });

  it("shows on a page that was loaded before the read that stored a new close", () => {
    const kept = keptWith("2026-06-05");
    expect(
      valuationFor(kept, { book: "book", newestClose: "2026-06-04" }),
    ).toBe(kept.live);
  });
});
