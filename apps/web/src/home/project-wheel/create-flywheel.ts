import { springOf, springRoles } from "@tuja/ui/motion/spring-roles";

const STEP = 1 / 240;
const MAX_SPEED = 26;
/** Drag of the bearing, for a wheel that turns fast. */
const BEARING_DRAG = 0.62;
/** How hard a detent pulls the wheel to the nearest slot. */
const DETENT_OMEGA = 11;
const DETENT_DRAG = 12;
/** Slots a second at which the detents begin to catch the wheel. */
const CATCH_SPEED = 1.7;
const REST_SPEED = 0.01;
const REST_OFFSET = 0.0008;

const spring = springOf(springRoles.aim);
const SEEK_OMEGA = (2 * Math.PI) / spring.response / 2;
const SEEK_DRAG = 2 * spring.dampingRatio * 1.15 * SEEK_OMEGA;

/**
 * A heavy wheel with a detent at each slot. Positions are in slots, so 1 is the
 * way from one slot to the next. A thrown wheel runs on its own weight, and the
 * detents stop it exactly on a slot.
 */
export function createFlywheel(position = 0) {
  let velocity = 0;
  let goal: number | undefined;
  let isHeld = false;
  let clock = 0;

  const step = () => {
    let push: number;
    if (goal === undefined) {
      const caught = Math.exp(-((velocity / CATCH_SPEED) ** 2));
      const pull =
        (-(DETENT_OMEGA ** 2) * Math.sin(2 * Math.PI * position)) /
        (2 * Math.PI);
      push =
        pull * (0.25 + 0.75 * caught) -
        velocity * (BEARING_DRAG + DETENT_DRAG * caught);
    } else {
      push = (goal - position) * SEEK_OMEGA ** 2 - velocity * SEEK_DRAG;
    }
    velocity += push * STEP;
    position += velocity * STEP;
  };

  return {
    get position() {
      return position;
    },
    get velocity() {
      return velocity;
    },
    get isHeld() {
      return isHeld;
    },
    get isResting() {
      const slot = goal ?? Math.round(position);
      return (
        !isHeld &&
        Math.abs(velocity) < REST_SPEED &&
        Math.abs(position - slot) < REST_OFFSET
      );
    },
    hold() {
      isHeld = true;
      velocity = 0;
      goal = undefined;
    },
    drag(slots: number) {
      position += slots;
    },
    throw(speed: number) {
      isHeld = false;
      goal = undefined;
      velocity = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, speed));
    },
    seek(slot: number) {
      isHeld = false;
      goal = slot;
    },
    jump(slot: number) {
      isHeld = false;
      goal = undefined;
      velocity = 0;
      position = slot;
    },
    advance(seconds: number) {
      if (isHeld) return;
      clock += Math.min(seconds, 1 / 15);
      while (clock >= STEP) {
        step();
        clock -= STEP;
      }
    },
  };
}

/** How far a wheel at rest on a slot turns when it is thrown at `speed`. */
export function throwDistance(speed: number) {
  const wheel = createFlywheel();
  wheel.throw(speed);
  for (let i = 0; i < 1200 && !wheel.isResting; i++) wheel.advance(1 / 60);
  return Math.round(wheel.position);
}
