/** Half of an icon. The icons run along the rim, so this is half of their track. */
const TRACK = 28;

/**
 * Whether a finger is on a part of the rim that shows. An upright phone cuts the
 * wheel off at its sides, so beside the card there is no rim to touch.
 *
 * `x` and `y` are from the hub, and `left` and `right` are the edges of the screen from it.
 */
export function touchesRim(
  { x, y }: { x: number; y: number },
  { radius, left, right }: { radius: number; left: number; right: number },
) {
  const distance = Math.hypot(x, y);
  const nearest = (x / distance) * radius;
  return (
    Math.abs(distance - radius) <= TRACK && nearest >= left && nearest <= right
  );
}
