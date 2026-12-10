/**
 * `value` limited to the range from `min` to `max`. When `max` is below `min`,
 * it returns `min`, so a box larger than the room keeps its start edge in view.
 *
 * @internal
 */
export function clamp(value: number, min: number, max: number) {
  return max < min ? min : Math.min(Math.max(value, min), max);
}
