import { expect, it } from "vitest";
import { createFlywheel } from "./create-flywheel.ts";

it.each([0.4, -3, 13])("comes to rest on a project at %s slots/s", (speed) => {
  const wheel = createFlywheel(0.3);
  wheel.throw(speed);
  for (let i = 0; i < 1200 && !wheel.isResting; i++) wheel.advance(1 / 60);
  expect(wheel.isResting).toBe(true);
  expect(Math.abs(wheel.position - Math.round(wheel.position))).toBeLessThan(
    0.001,
  );
});
