import { CRITICAL_BAND, freeMotion, type MotionState } from "./spring-path.ts";
import type { Spring } from "./spring-roles.ts";

/** One axis of a motion: where it is, at what speed, and where it goes. */
interface Leg {
  readonly from: MotionState;
  readonly target: number;
}

/** How far past `bounce`, in the units of the leg, the overshoot may go and still count as within it. */
const TOLERANCE = 0.01;
/** The highest damping ratio the search tries. A leg whose start speed cannot be held to the bounce gets this value. */
const MAX_DAMPING = 3;
/** The search for the damping ratio stops once it has narrowed the ratio to within this step. */
const DAMPING_STEP = 0.005;

/** The times after the start at which a free spring stops and turns back, earliest first. */
function turnsOf(omega: number, zeta: number, x0: number, v0: number) {
  if (Math.abs(zeta - 1) < CRITICAL_BAND) {
    return [v0 / (omega * (v0 + omega * x0))];
  }
  if (zeta < 1) {
    const omegaD = omega * Math.sqrt(1 - zeta * zeta);
    const sineV = (omega * omega * x0 + zeta * omega * v0) / omegaD;
    const phase = ((Math.atan2(v0, sineV) % Math.PI) + Math.PI) % Math.PI;
    return [0, 1, 2].map((turn) => (phase + turn * Math.PI) / omegaD);
  }
  const root = Math.sqrt(zeta * zeta - 1);
  const fast = -omega * (zeta + root);
  const slow = -omega * (zeta - root);
  const slowShare = (v0 - fast * x0) / (slow - fast);
  const fastShare = x0 - slowShare;
  return [Math.log((-fast * fastShare) / (slow * slowShare)) / (slow - fast)];
}

/**
 * How far the spring goes past its target: the distance at its first turn on
 * the opposite side of the target from where the leg starts.
 */
function overshootOf(spring: Spring, { from, target }: Leg) {
  const omega = (2 * Math.PI) / spring.response;
  const x0 = from.value - target;
  const v0 = from.velocity;
  const side = Math.sign(x0) || Math.sign(v0);
  if (side === 0) return 0;
  const motion = freeMotion(omega, spring.dampingRatio, x0, v0);
  for (const time of turnsOf(omega, spring.dampingRatio, x0, v0)) {
    if (!(time > 0)) continue;
    const { x } = motion(time);
    if (Math.sign(x) === -side) return Math.abs(x);
  }
  return 0;
}

/**
 * The spring for a travel of several legs at once: the spring of `role`,
 * with just enough extra damping to keep every leg within `bounce` past its
 * target.
 *
 * The system spring overshoots by a fixed share of the distance, so a far jump
 * overshoots far. A viewer sees the bounce as a size on the screen, not as a
 * share of the distance. A near jump keeps the role's spring and bounce. A far
 * jump keeps the role's response and ends with the same small bounce. Each leg
 * starts from its current position and speed, so an interrupted travel stays
 * within the bounce too.
 *
 * @internal
 */
export function boundedBounceSpring(
  role: Spring,
  legs: readonly Leg[],
  bounce: number,
): Spring {
  const fits = (dampingRatio: number) =>
    legs.every(
      (leg) =>
        overshootOf({ ...role, dampingRatio }, leg) <= bounce + TOLERANCE,
    );
  if (fits(role.dampingRatio)) return role;
  if (!fits(MAX_DAMPING)) return { ...role, dampingRatio: MAX_DAMPING };
  let low = role.dampingRatio;
  let high = MAX_DAMPING;
  while (high - low > DAMPING_STEP) {
    const middle = (low + high) / 2;
    if (fits(middle)) high = middle;
    else low = middle;
  }
  return { ...role, dampingRatio: high };
}
