import { describe, expect, it } from "vitest";
import { tallyPassed } from "./tally-passed.ts";

const passed = (...points: (number | null)[]) =>
  points.map((aheadPct) => ({ aheadPct }));

describe("tallyPassed", () => {
  it("says all only when every stock has a price and is on that side", () => {
    expect(tallyPassed(passed(-1, -2))).toEqual({ kind: "allBehind", n: 2 });
    expect(tallyPassed(passed(-1, null))).toEqual({ kind: "someBehind", n: 1 });
    expect(tallyPassed(passed(3, 2))).toEqual({ kind: "allAhead", n: 2 });
    expect(tallyPassed(passed(3, 0))).toEqual({ kind: "someAhead", n: 1 });
  });

  it("counts the stocks behind when there are stocks on both sides", () => {
    expect(tallyPassed(passed(5, 1, 0, -2))).toEqual({
      kind: "someBehind",
      n: 1,
    });
  });

  it("only counts the stocks when no price tells one from the index", () => {
    expect(tallyPassed(passed(null, 0))).toEqual({ kind: "count", n: 2 });
  });
});
