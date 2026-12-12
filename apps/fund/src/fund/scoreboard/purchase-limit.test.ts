import { describe, expect, it } from "vitest";
import { purchaseLimit } from "./purchase-limit.ts";

describe("purchaseLimit", () => {
  it("is 40% with no record", () => {
    expect(purchaseLimit({ judged: 0, hits: 0 })).toEqual({
      limitPct: 40,
      hitRate: 0.6,
      judged: 0,
      hits: 0,
    });
  });

  it("rounds half the Kelly fraction down to a whole percent", () => {
    // p = 13 / 21, so half of 3p − 1 is 42.86%.
    expect(purchaseLimit({ judged: 1, hits: 1 }).limitPct).toBe(42);
  });

  it("stays between 20% and 60%", () => {
    expect(purchaseLimit({ judged: 40, hits: 40 }).limitPct).toBe(60);
    expect(purchaseLimit({ judged: 20, hits: 0 }).limitPct).toBe(20);
  });
});
