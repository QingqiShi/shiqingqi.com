import { describe, expect, it } from "vitest";
import { isTradingDay } from "./is-trading-day.ts";

describe("isTradingDay", () => {
  it("is true on an ordinary weekday and false on a weekend", () => {
    expect(isTradingDay("2026-11-24")).toBe(true);
    expect(isTradingDay("2026-11-28")).toBe(false);
    expect(isTradingDay("2026-11-29")).toBe(false);
  });

  it("is false on a holiday by rule, and true the next day", () => {
    expect(isTradingDay("2026-11-26")).toBe(false);
    expect(isTradingDay("2026-11-27")).toBe(true);
    expect(isTradingDay("2026-04-03")).toBe(false);
  });

  it("moves a Saturday holiday to the Friday before and a Sunday one to the Monday after", () => {
    expect(isTradingDay("2026-07-03")).toBe(false);
    expect(isTradingDay("2027-06-18")).toBe(false);
    expect(isTradingDay("2022-12-26")).toBe(false);
  });

  it("does not move New Year's Day on a Saturday into the old year", () => {
    expect(isTradingDay("2021-12-31")).toBe(true);
  });
});
