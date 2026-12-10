import { describe, expect, it } from "vitest";
import { addTradingDays } from "./add-trading-days.ts";

describe("addTradingDays", () => {
  it("skips weekends and holidays in both directions", () => {
    // 2026-11-20 is a Friday; 2026-11-26 is Thanksgiving.
    expect(addTradingDays("2026-11-20", 1)).toBe("2026-11-23");
    expect(addTradingDays("2026-11-23", -1)).toBe("2026-11-20");
    expect(addTradingDays("2026-11-25", 1)).toBe("2026-11-27");
    expect(addTradingDays("2026-11-30", -3)).toBe("2026-11-24");
  });
});
