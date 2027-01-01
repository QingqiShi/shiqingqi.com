import type { PaperColors } from "./paper-colors.ts";

export interface Point {
  x: number;
  y: number;
}

/** How one piece of paper leaves the icon that shoots it. */
export interface Shot {
  from: Point;
  /** How high it rises, in px. */
  height: number;
  /** How far it goes to the side while it rises, in px. */
  aside: number;
  colors: PaperColors;
  /** 1 on a phone, and larger on a larger screen. */
  scale: number;
}

/** A piece of paper in the air. */
export interface Paper {
  move: (seconds: number) => void;
  draw: (context: CanvasRenderingContext2D) => void;
  /** The height of its topmost point, in px from the top of the canvas. */
  readonly top: number;
}

/** px per second squared. */
export const GRAVITY = 1100;
/** How much the air slows paper that still flies folded, per second. */
export const FLIGHT_DRAG = 1.6;

export const between = (from: number, to: number) =>
  from + Math.random() * (to - from);

/** The speed at the start that carries folded paper to this height. */
export function launchSpeed(height: number) {
  const climb = (speed: number) =>
    speed / FLIGHT_DRAG -
    (GRAVITY / FLIGHT_DRAG ** 2) *
      Math.log(1 + (speed * FLIGHT_DRAG) / GRAVITY);
  let low = 0;
  let high = 6000;
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (climb(middle) < height) low = middle;
    else high = middle;
  }
  return low;
}

/** The speed to the side that carries folded paper this far until it starts to fall. */
export const launchSpeedAside = (distance: number) =>
  (distance * FLIGHT_DRAG) / 0.72;

/** How far paper has unfolded, from 0 to 1. It slows down when it does. */
export function unfolded(age: number) {
  const t = Math.min(Math.max((age - 0.35) / 0.75, 0), 1);
  return t * t * (3 - 2 * t);
}

/** A slow draught that carries neighbours the same way. */
export function draught({ x, y }: Point, time: number): Point {
  return {
    x:
      34 * Math.sin(y * 0.007 + time * 0.9) +
      22 * Math.sin(x * 0.011 - time * 1.7),
    y: 16 * Math.sin(x * 0.009 + time * 1.3),
  };
}
