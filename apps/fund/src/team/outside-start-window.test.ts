import { describe, expect, it } from "vitest";
import { outsideStartWindow } from "./outside-start-window.ts";

/** A time on this computer's clock on Wednesday 2 December 2026, or on another day of that month. */
const at = (hour: number, minute: number, day = 2) =>
  new Date(2026, 11, day, hour, minute);

describe("outsideStartWindow", () => {
  it("accepts a start by the scheduled job from its time to two hours after it", () => {
    expect(outsideStartWindow("10:00", at(10, 0))).toBeNull();
    expect(outsideStartWindow("10:00", at(11, 17))).toBeNull();
    expect(outsideStartWindow("10:00", at(12, 0))).toBeNull();
  });

  it("rejects a start that comes before its time or more than two hours after it, such as one that the computer slept through", () => {
    expect(outsideStartWindow("10:00", at(6, 30))).toMatch(/outside/);
    expect(outsideStartWindow("10:00", at(12, 1))).toMatch(/outside/);
  });

  it("rejects a start on a weekend, at any hour", () => {
    expect(outsideStartWindow("10:00", at(10, 30, 5))).toMatch(/Saturday/);
  });
});
