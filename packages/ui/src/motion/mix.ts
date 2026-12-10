/** `value` clamped to the range 0 to 1. */
export function unit(value: number) {
  return Math.min(1, Math.max(0, value));
}

/** 0 up to `from`, 1 from `to` onward, and a smooth curve between. */
export function smoothstep(from: number, to: number, value: number) {
  const t = unit((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/** The value that is the fraction `t` of the way from `from` to `to`. */
export function mix(from: number, to: number, t: number) {
  return from + (to - from) * t;
}
