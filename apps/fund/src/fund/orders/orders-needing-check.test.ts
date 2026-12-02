import { describe, expect, it } from "vitest";
import { ordersNeedingCheck } from "./orders-needing-check.ts";
import { statusAfterCheck } from "./status-after-check.ts";

const MONDAY = "2026-11-23";
const order = (
  placedFor: string,
  validUntil: string,
  checkedThrough: string | null,
) => ({
  id: `${placedFor}-${String(checkedThrough)}`,
  status: "open" as const,
  placedFor,
  validUntil,
  checkedThrough,
});

describe("ordersNeedingCheck", () => {
  it("has nothing to ask of an order made on a Saturday until the Monday is over", () => {
    const madeOnSaturday = order("2026-11-21", "2026-11-25", null);
    expect(ordersNeedingCheck([madeOnSaturday], MONDAY)).toEqual([]);
    expect(ordersNeedingCheck([madeOnSaturday], "2026-11-24")).toEqual([
      { order: madeOnSaturday, through: MONDAY },
    ]);
  });

  it("has nothing to ask of an order that lived only through a weekend", () => {
    const saturdayOnly = order("2026-11-21", "2026-11-21", null);
    const toSunday = order("2026-11-21", "2026-11-22", null);
    expect(ordersNeedingCheck([saturdayOnly, toSunday], "2026-11-24")).toEqual(
      [],
    );
  });

  it("waits for each session before the meeting, the Friday before a Monday", () => {
    const checkedFriday = order("2026-11-19", "2026-11-25", "2026-11-20");
    const checkedThursday = order("2026-11-19", "2026-11-25", "2026-11-19");
    const neverChecked = order("2026-11-20", "2026-11-26", null);
    const placedToday = order(MONDAY, "2026-11-25", null);
    const checkedToItsEnd = order("2026-11-16", "2026-11-17", "2026-11-17");

    expect(
      ordersNeedingCheck(
        [
          checkedFriday,
          checkedThursday,
          neverChecked,
          placedToday,
          checkedToItsEnd,
        ],
        MONDAY,
      ),
    ).toEqual([
      { order: checkedThursday, through: "2026-11-20" },
      { order: neverChecked, through: "2026-11-20" },
    ]);
  });
});

describe("statusAfterCheck", () => {
  it("expires an order once its last session is checked without a fill", () => {
    const live = order("2026-11-19", "2026-11-23", null);
    expect(statusAfterCheck(live, "2026-11-20")).toBe("open");
    expect(statusAfterCheck(live, "2026-11-23")).toBe("expired");
  });
});
