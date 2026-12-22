import { expect, test } from "vitest";
import { spreadLabels } from "./spread-labels.ts";

test("labels keep their places while they do not overlap", () => {
  expect(spreadLabels([20, 90, 180], { size: 36, length: 264 })).toEqual([
    20, 90, 180,
  ]);
});

test("labels that would overlap stand one below the other, inside the drawing", () => {
  expect(spreadLabels([5, 6, 7], { size: 36, length: 264 })).toEqual([
    18, 54, 90,
  ]);
  expect(spreadLabels([240, 250, 260], { size: 36, length: 264 })).toEqual([
    174, 210, 246,
  ]);
});
