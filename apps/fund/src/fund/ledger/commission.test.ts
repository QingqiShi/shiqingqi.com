import { describe, expect, it } from "vitest";
import { commission } from "./commission.ts";

describe("commission", () => {
  it("charges USD 0.005 a share, at least USD 1, at most 1% of the value", () => {
    expect(commission(1000, 50)).toBe(5);
    expect(commission(10, 200)).toBe(1);
    expect(commission(10, 2)).toBe(0.2);
  });
});
