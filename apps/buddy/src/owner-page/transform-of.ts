import { px } from "@tuja/ui/motion/px";
import type { Point } from "#src/pet/types.ts";

export const transformOf = (
  { x, y }: Point,
  scaleX: number,
  scaleY: number = scaleX,
) =>
  `translate(${px(x)}, ${px(y)}) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
