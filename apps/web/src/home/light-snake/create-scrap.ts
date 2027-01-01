import {
  between,
  draught,
  FLIGHT_DRAG,
  GRAVITY,
  launchSpeed,
  launchSpeedAside,
  unfolded,
  type Paper,
  type Shot,
} from "./launch-speed.ts";
import { shadeOf } from "./paper-colors.ts";

/** How much the air slows a scrap that it meets on its edge, per second. */
const EDGE_DRAG = 3.8;
/** And how much more when it meets the whole side. */
const SIDE_DRAG = 24;

const SHAPES = [
  { width: 6, height: 9.5, isRound: false },
  { width: 3.4, height: 13, isRound: false },
  { width: 7.5, height: 7.5, isRound: true },
] as const;

/**
 * A small piece of paper that turns over and over about an axis in the plane of
 * the page. The air pushes against its side, so it glides to where it leans, and
 * drops faster while it stands on its edge.
 */
export function createScrap({
  from,
  height,
  aside,
  colors,
  scale,
}: Shot): Paper {
  const shape = SHAPES[Math.floor(Math.random() ** 1.4 * SHAPES.length)];
  const size = scale * between(0.8, 1.25);
  const width = shape.width * size;
  const length = shape.height * size;
  const lightness = between(0.75, 1.4);
  const lean = between(0, Math.PI);
  const flipSpeed = between(4.5, 10) * (Math.random() < 0.5 ? 1 : -1);
  const turnSpeed = between(-1.4, 1.4);
  let axis = between(0, Math.PI * 2);
  let flip = between(0, Math.PI * 2);
  let age = 0;
  let { x, y } = from;
  let vx = launchSpeedAside(aside);
  let vy = -launchSpeed(height);

  return {
    get top() {
      return y;
    },
    move(seconds) {
      age += seconds;
      const open = unfolded(age);
      flip += flipSpeed * seconds * (2 - open);
      axis += turnSpeed * seconds;
      const nx = -Math.sin(axis) * Math.sin(flip);
      const ny = Math.cos(axis) * Math.sin(flip);
      const air = draught({ x, y }, age);
      const towards = (vx - air.x) * nx + (vy - air.y) * ny;
      const against =
        Math.min(SIDE_DRAG * lightness * open * seconds, 1) * towards;
      const slow = Math.exp(
        -(FLIGHT_DRAG + (EDGE_DRAG * lightness - FLIGHT_DRAG) * open) * seconds,
      );
      vx = air.x * open + (vx - against * nx - air.x * open) * slow;
      vy = (vy - against * ny) * slow + GRAVITY * seconds;
      x += vx * seconds;
      y += vy * seconds;
    },
    draw(context) {
      const facing = Math.cos(flip);
      const isFront = facing > 0;
      const side = isFront ? 1 : -1;
      context.save();
      context.translate(x, y);
      context.rotate(axis);
      // Paper on its edge is still a thin line.
      context.scale(1, Math.max(Math.abs(facing), 0.08));
      context.rotate(lean);
      context.fillStyle = shadeOf(
        isFront ? colors.front : colors.back,
        -Math.sin(axis) * Math.sin(flip) * side,
        Math.cos(axis) * Math.sin(flip) * side,
        Math.abs(facing),
      );
      if (shape.isRound) {
        context.beginPath();
        context.arc(0, 0, width / 2, 0, Math.PI * 2);
        context.fill();
      } else {
        context.fillRect(-width / 2, -length / 2, width, length);
      }
      context.restore();
    },
  };
}
