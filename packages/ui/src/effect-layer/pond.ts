import { smoothstep } from "../motion/mix.ts";

/**
 * The water of a pond after a stone falls in, as one height field. Both the
 * bend of the content under the water and the light on the water are
 * computed from it. Lengths are CSS px and times are seconds.
 *
 * @internal
 */
export const POND = {
  speed: 580,
  wavelength: 150,
  amplitude: 6.5,
  /**
   * How deep the content lies under the surface, and the index of
   * refraction of the water, for `refractionOffset`.
   */
  depth: 150,
  index: 1.33,
  /** The distance over which a ring's height falls off as the ring spreads. */
  spread: 120,
  /** The time in which the rings die down. */
  damping: 0.8,
  /** The width of the shore: the rings fade out over it at the edge. */
  shore: 14,
  /** The most time that a pond takes to calm. */
  longest: 0.66,
  /** The time over which the last rings fade out, when the pond is large. */
  lastFade: 0.15,
  /**
   * The most stones whose rings run at one time. When another stone lands,
   * the oldest stone's rings fade out over `lastFade`.
   */
  stones: 4,
} as const;

/**
 * The most stones that a pond keeps: `POND.stones` that run, and one more
 * that fades out.
 *
 * @internal
 */
export const STONE_SLOTS = POND.stones + 1;

/** The length of the train of rings: the water is flat further behind the front. */
const TRAIN = POND.wavelength * 2.5;

/** @internal */
export const PROFILE_STEP = 0.5;

/**
 * The most entries a profile has: enough for the front to cross the pond.
 *
 * @internal
 */
export const PROFILE_LENGTH =
  Math.ceil((POND.speed * POND.longest) / PROFILE_STEP) + 2;

/**
 * The height of the water at `distance` from where the stone landed, `time`
 * seconds later. The train of rings has its highest crest just behind the
 * front, and its crests die out further behind. The water at the touch
 * point itself stays flat.
 */
function heightAt(distance: number, time: number) {
  const behind = POND.speed * time - distance;
  if (behind <= 0 || behind >= TRAIN) return 0;
  const envelope =
    smoothstep(0, POND.wavelength / 2, behind) *
    Math.exp(-behind / POND.wavelength) *
    smoothstep(TRAIN, TRAIN - POND.wavelength, behind);
  const spread = 1 / Math.sqrt(1 + distance / POND.spread);
  const damping = Math.exp(-time / POND.damping);
  const centre = smoothstep(0, POND.wavelength / 2, distance);
  return (
    POND.amplitude *
    envelope *
    spread *
    damping *
    centre *
    Math.sin((2 * Math.PI * behind) / POND.wavelength)
  );
}

/**
 * The time at which the last ring of a stone that landed at (`x`, `y`) has
 * left a pond of `width` by `height`.
 *
 * @internal
 */
export function pondEnd(x: number, y: number, width: number, height: number) {
  const farthest = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  return Math.min(POND.longest, (farthest + TRAIN) / POND.speed);
}

/**
 * The slope of the water at `time`, as the radial derivative of the height:
 * one entry for each `PROFILE_STEP` of distance from the touch point, out to
 * the front. The rings fade out over the `POND.lastFade` seconds before
 * `end`, the time that `pondEnd` gives. The bend of the content and the
 * light on the water both read this profile, so they show the same
 * surface.
 *
 * @internal
 */
export function slopeProfile(time: number, end: number) {
  const fade = smoothstep(end, end - POND.lastFade, time);
  const count = Math.min(
    PROFILE_LENGTH,
    Math.ceil((POND.speed * time) / PROFILE_STEP) + 2,
  );
  const half = PROFILE_STEP / 2;
  // Entry `at` is the difference of the heights half a step to each side of
  // it. The first entry has no height behind the touch point, so it uses
  // the height at the touch point and only half a step.
  let behind = heightAt(0, time);
  const profile = new Float32Array(count);
  for (let at = 0; at < count; at++) {
    const ahead = heightAt(at * PROFILE_STEP + half, time);
    profile[at] = (fade * (ahead - behind)) / (at === 0 ? half : PROFILE_STEP);
    behind = ahead;
  }
  return profile;
}
