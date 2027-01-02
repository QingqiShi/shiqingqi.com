import { expect, it } from "vitest";
import { touchesRim } from "./touches-rim.ts";

const phone = { radius: 242, left: -189, right: 189 };
const tablet = { radius: 380, left: -410, right: 410 };

it.each([
  ["beside the card", { x: -150, y: 0 }, phone, false],
  [
    "at the edge, where the rim is off the screen",
    { x: 185, y: 115 },
    phone,
    false,
  ],
  [
    "on the edge of an icon that is off the screen",
    { x: 186, y: 121 },
    phone,
    false,
  ],
  ["on the marks below the card", { x: 150, y: 188 }, phone, true],
  ["on the side of a whole wheel", { x: 370, y: 20 }, tablet, true],
  ["between the card and a whole wheel", { x: 280, y: 0 }, tablet, false],
])("a finger %s", (_, finger, wheel, touches) => {
  expect(touchesRim(finger, wheel)).toBe(touches);
});
