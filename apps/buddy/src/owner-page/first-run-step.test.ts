import { expect, test } from "vitest";
import { firstRunStep } from "./first-run-step.ts";

test("waits for a Mac, then for its first upload, then shows the pet", () => {
  expect(firstRunStep(0, null)).toBe("waiting-mac");
  expect(firstRunStep(1, null)).toBe("waiting-data");
  expect(firstRunStep(1, 1_700_000_000_000)).toBeNull();
});

test("a pet whose Macs were all disconnected stays on the page", () => {
  expect(firstRunStep(0, 1_700_000_000_000)).toBeNull();
});
