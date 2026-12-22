import { expect, it } from "vitest";
import { nextCheck } from "./next-check.ts";

const on = (checkBy: string | null) => ({
  condition: String(checkBy),
  checkBy,
});

it("takes the soonest date from today on, then the last date that passed, then a condition without a date", () => {
  const today = "2026-12-22";
  expect(
    nextCheck(
      [on(null), on("2027-03-12"), on("2026-12-22"), on("2026-12-01")],
      today,
    ),
  ).toEqual(on("2026-12-22"));
  expect(
    nextCheck([on("2026-11-02"), on(null), on("2026-12-01")], today),
  ).toEqual(on("2026-12-01"));
  expect(nextCheck([on(null)], today)).toEqual(on(null));
  expect(nextCheck([], today)).toBeNull();
});
