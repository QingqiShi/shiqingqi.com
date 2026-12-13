import { describe, expect, it } from "vitest";
import { annualisedReturnPct } from "./annualised-return-pct.ts";

describe("annualisedReturnPct", () => {
  it("gives the yearly rate that compounds to the target", () => {
    expect(annualisedReturnPct(100, 120, "2026-06-10", "2027-06-10")).toBe(20);
    expect(annualisedReturnPct(100, 121, "2026-06-10", "2028-06-09")).toBe(10);
    expect(annualisedReturnPct(100, 80, "2026-06-10", "2027-06-10")).toBe(-20);
  });

  it("gives no rate for a date that is not after the start", () => {
    expect(annualisedReturnPct(100, 120, "2026-06-10", "2026-06-10")).toBe(
      null,
    );
  });
});
