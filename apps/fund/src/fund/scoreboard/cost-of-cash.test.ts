import { describe, expect, it } from "vitest";
import { costOfCash } from "./cost-of-cash.ts";

describe("costOfCash", () => {
  it("adds up each day's index return on the cash held at the close before", () => {
    const index = [
      { date: "2026-03-02", close: 100 },
      { date: "2026-03-03", close: 110 },
      { date: "2026-03-04", close: 99 },
    ];
    const closes = [
      { date: "2026-03-02", cash: 1000 },
      { date: "2026-03-03", cash: 500 },
      { date: "2026-03-04", cash: 500 },
      // A point after the last close, which has no index close of its own.
      { date: "2026-03-05", cash: 0 },
    ];
    // 1000 × 10% on the 3rd, then 500 × −10% on the 4th.
    expect(costOfCash(closes, index)).toBe(50);
  });
});
