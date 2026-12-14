import { describe, expect, it } from "vitest";
import { weightAgainstTarget } from "./weight-against-target.ts";

describe("weightAgainstTarget", () => {
  it("shows only the weight before the first ideal portfolio", () => {
    expect(
      weightAgainstTarget(
        { decision: "own", weightPct: 0, targetPct: null },
        false,
      ).kind,
    ).toBe("weight");
  });

  it("says when an own case is not in the ideal portfolio, and not when a watch case is not", () => {
    expect(
      weightAgainstTarget(
        { decision: "own", weightPct: 3, targetPct: null },
        true,
      ),
    ).toEqual({ kind: "notInIdeal", weight: "3.0%" });
    expect(
      weightAgainstTarget(
        { decision: "watch", weightPct: 0, targetPct: null },
        true,
      ).kind,
    ).toBe("weight");
  });

  it("shows one figure when the weight rounds to the target", () => {
    expect(
      weightAgainstTarget(
        { decision: "own", weightPct: 5.4186, targetPct: 5.42 },
        true,
      ),
    ).toEqual({ kind: "reached", target: "5.4%" });
  });

  it("shows the target and the weight when they differ", () => {
    expect(
      weightAgainstTarget(
        { decision: "watch", weightPct: 0, targetPct: 28 },
        true,
      ),
    ).toEqual({ kind: "toTarget", target: "28.0%", weight: "0.0%" });
  });
});
