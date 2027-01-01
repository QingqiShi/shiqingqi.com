import { smoothstep, unit } from "../motion/mix.ts";

/**
 * The size of the light, as shares of the element's height unless a comment
 * says otherwise.
 *
 * @internal
 */
export const CAUSTIC = {
  unit: 0.8,
  /** Half the width and the height of the sheet of glass, in units. */
  sheet: [2, 1.25],
  /** The half axes of the ellipse of the sheet that lets light through, in units. */
  rim: [1.95, 1.2],
  /** Where the middle of the glass is, down from the top of the element. */
  top: 0.12,
  /** The height over which the light runs out. */
  stage: 1.12,
  /** Light texels for each CSS px. */
  density: 1.5,
  columns: 220,
  rows: 140,
  wavelengths: 16,
} as const;

/**
 * How far the middle of the glass is from the right edge of an element, in
 * units. A wide element shows more of the light, so that it does not
 * huddle in the corner.
 *
 * @internal
 */
export function causticInset(width: number, height: number) {
  return 0.45 + 0.4 * unit((width / height - 1.1) / 1.1);
}

/** The seconds after which the light no longer moves. */
const REST = 12;
/** The seconds in which the light comes on. */
const RISE = 1.2;
/** Where the light starts, on the clock of the glass, and how far it goes at first and after that. */
const START = 15.2;
const SWEEP = 2.9;
const DRIFT = 1.1;
/** One step moves the light by less than a fifth of a pixel, and a light that has slowed down does not draw again until it takes one. */
const PHASE_STEPS = 512;

/**
 * The light at `age` seconds after it came on: `phase` is the clock of the
 * glass, and `power` goes from 0 to 1. It sweeps in, slows down and comes to
 * rest, so that nothing draws while the page stays open.
 *
 * @internal
 */
export function causticAt(age: number) {
  const at = Math.min(age, REST);
  const left = 1 - at / REST;
  const phase =
    START + SWEEP * (1 - Math.exp(-at * 1.1)) + DRIFT * (1 - left * left);
  return {
    phase: Math.round(phase * PHASE_STEPS) / PHASE_STEPS,
    power: smoothstep(0, RISE, at),
    isResting: age >= REST,
  };
}

/** @internal */
export const CAUSTIC_REST = causticAt(REST);
