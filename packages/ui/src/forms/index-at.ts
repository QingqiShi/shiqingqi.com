/**
 * How far a press moves along the track, in CSS px, before it counts as a
 * drag and not a click.
 *
 * @internal
 */
export const DRAG_THRESHOLD = 2;

/**
 * Converts `x` to a stop index. Between two stop centres the index is
 * fractional, and it never goes below the first stop or above the last.
 *
 * @internal
 */
export function indexAt(centres: readonly number[], x: number) {
  const after = centres.findIndex((centre) => centre > x);
  if (after <= 0) {
    return after === 0 ? 0 : centres.length - 1;
  }
  const before = centres[after - 1];
  return after - 1 + (x - before) / (centres[after] - before);
}
