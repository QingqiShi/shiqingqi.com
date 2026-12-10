import { cssEasing } from "./css-easing.ts";
import type { Tween } from "./spring-roles.ts";

/**
 * Converts a CSS time in ms, such as a `duration` token, to seconds.
 */
export function cssSeconds(time: string) {
  return Number.parseFloat(time) / 1000;
}

/**
 * A tween from a `duration` token and an `easing` token. It is linear when
 * `easing` is omitted.
 */
export function cssTween(time: string, easing?: string): Tween {
  const duration = cssSeconds(time);
  return easing === undefined
    ? { duration }
    : { duration, easing: cssEasing(easing) };
}
