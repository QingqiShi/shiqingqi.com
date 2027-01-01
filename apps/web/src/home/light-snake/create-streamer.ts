import {
  between,
  draught,
  FLIGHT_DRAG,
  GRAVITY,
  launchSpeed,
  launchSpeedAside,
  unfolded,
  type Paper,
  type Point,
  type Shot,
} from "./launch-speed.ts";
import { shadeOf } from "./paper-colors.ts";

const JOINTS = 12;
/** Points of the strip between two joints. */
const SAMPLES = 10;
const DRAG = 8.5;

interface Joint extends Point {
  vx: number;
  vy: number;
}

/** One place on the strip, as the visitor sees it. */
interface Slice {
  left: Point;
  right: Point;
  isFront: boolean;
  color: string;
}

/**
 * A curled paper ribbon. A chain of joints carries it through the air, and the
 * strip winds round that chain as a helix in space: wide turns make a curl, and
 * turns without a radius make a twist.
 */
export function createStreamer({
  from,
  height,
  aside,
  colors,
  scale,
}: Shot): Paper {
  const isCurl = Math.random() < 0.68;
  const length = between(95, 185) * scale;
  const link = length / (JOINTS - 1);
  const half = (isCurl ? between(2.6, 3.8) : between(3.2, 4.6)) * scale;
  const radius = (isCurl ? between(4.5, 8) : between(0, 1.5)) * scale;
  const pitch = (isCurl ? between(19, 27) : between(38, 64)) * scale;
  const hand = Math.random() < 0.5 ? 1 : -1;
  const spin = hand * between(2.5, 6);
  const lightness = between(0.85, 1.3);
  const wave = between(0, Math.PI * 2);
  let phase = between(0, Math.PI * 2);
  let age = 0;

  // The end of the ribbon flies lower than its head, so that it unrolls on the way.
  const joints: Joint[] = Array.from({ length: JOINTS }, (_, i) => ({
    ...from,
    vx: launchSpeedAside(aside * (1 - i * 0.022)),
    vy: -launchSpeed(Math.max(height - i * link * 0.85, 20)),
  }));

  const keepLinks = () => {
    for (let i = 1; i < JOINTS; i++) {
      const a = joints[i - 1];
      const b = joints[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy);
      // Paper does not stretch, and a curl does not close up all the way.
      const shortest = link * 0.5 * unfolded(age);
      const wanted = Math.min(Math.max(distance, shortest), link);
      if (distance === wanted) continue;
      const push = (distance - wanted) / 2 / (distance || 1);
      const px = distance ? dx * push : (Math.random() - 0.5) * shortest;
      const py = distance ? dy * push : -shortest / 2;
      a.x += px;
      a.y += py;
      b.x -= px;
      b.y -= py;
    }
  };

  /** The middle line, smooth across the joints, with its direction. */
  const middleAt = (i: number, t: number) => {
    const at = (index: number) =>
      joints[Math.min(Math.max(index, 0), JOINTS - 1)];
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const spline = (a: number, b: number, c: number, d: number) => ({
      value:
        b +
        (t *
          (c -
            a +
            t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))) /
          2,
      slope:
        (c -
          a +
          t *
            (2 * (2 * a - 5 * b + 4 * c - d) + t * 3 * (3 * (b - c) + d - a))) /
        2,
    });
    const x = spline(p0.x, p1.x, p2.x, p3.x);
    const y = spline(p0.y, p1.y, p2.y, p3.y);
    const size = Math.hypot(x.slope, y.slope) || 1;
    return {
      x: x.value,
      y: y.value,
      tx: x.slope / size,
      ty: y.slope / size,
    };
  };

  const slices = (): Slice[] => {
    // In flight the ribbon is pulled straight. It curls up when it slows down.
    const wide = radius * (0.3 + 0.7 * unfolded(age));
    const turn = (Math.PI * 2 * hand) / pitch;
    const climb = Math.hypot(1, wide * turn);
    const along = 1 / climb;
    const around = (wide * turn) / climb;
    const count = (JOINTS - 1) * SAMPLES;
    return Array.from({ length: count + 1 }, (_, n) => {
      const i = Math.min(Math.floor(n / SAMPLES), JOINTS - 2);
      const { x, y, tx, ty } = middleAt(i, n / SAMPLES - i);
      const angle = phase + (n / SAMPLES) * link * turn;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Across the middle line, in the plane of the page.
      const ax = -ty;
      const ay = tx;
      const end = Math.min(1, (Math.min(n, count - n) * 2) / SAMPLES + 0.25);
      const wx = (tx * around + ax * sin * along) * half * end;
      const wy = (ty * around + ay * sin * along) * half * end;
      const cx = x + ax * cos * wide;
      const cy = y + ay * cos * wide;
      const isFront = sin > 0;
      const side = isFront ? 1 : -1;
      return {
        left: { x: cx + wx, y: cy + wy },
        right: { x: cx - wx, y: cy - wy },
        isFront,
        color: shadeOf(
          isFront ? colors.front : colors.back,
          ax * cos * side,
          ay * cos * side,
          Math.abs(sin),
        ),
      };
    });
  };

  return {
    get top() {
      return Math.min(...joints.map(({ y }) => y));
    },
    move(seconds) {
      age += seconds;
      phase += spin * seconds * (1.6 - unfolded(age));
      const open = unfolded(age);
      const drag = FLIGHT_DRAG + (DRAG * lightness - FLIGHT_DRAG) * open;
      const before = joints.map(({ x, y }) => ({ x, y }));
      joints.forEach((joint, i) => {
        const air = draught(joint, age);
        // A wave runs down the ribbon as it falls.
        const sway = 75 * Math.sin(wave + i * 0.55 - age * 3.4);
        const slow = Math.exp(-drag * seconds);
        const windX = (air.x + sway) * open;
        const windY = air.y * open + GRAVITY / drag;
        joint.vx = windX + (joint.vx - windX) * slow;
        joint.vy = windY + (joint.vy - windY) * slow;
        joint.x += joint.vx * seconds;
        joint.y += joint.vy * seconds;
      });
      for (let round = 0; round < 4; round++) keepLinks();
      joints.forEach((joint, i) => {
        joint.vx = (joint.x - before[i].x) / seconds;
        joint.vy = (joint.y - before[i].y) / seconds;
      });
    },
    draw(context) {
      const strip = slices();
      context.lineWidth = 0.7;
      context.lineJoin = "round";
      // The far half of each turn lies behind the near half.
      for (const isFront of [false, true]) {
        for (let start = 0; start < strip.length - 1;) {
          const { color } = strip[start];
          let end = start + 1;
          while (end < strip.length - 1 && strip[end].color === color) end++;
          if (strip[start].isFront === isFront) {
            context.beginPath();
            for (let i = start; i <= end; i++) {
              context.lineTo(strip[i].left.x, strip[i].left.y);
            }
            for (let i = end; i >= start; i--) {
              context.lineTo(strip[i].right.x, strip[i].right.y);
            }
            context.closePath();
            context.fillStyle = color;
            context.strokeStyle = color;
            context.fill();
            context.stroke();
          }
          start = end;
        }
      }
    },
  };
}
