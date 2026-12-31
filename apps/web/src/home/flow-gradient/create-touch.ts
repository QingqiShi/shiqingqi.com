import type { FlowPointer } from "./run-flow-gradient";

const STEP = 1 / 120;
/** The rings that the shader can show at a time. */
const RINGS = 2;
const FAR_AWAY = [0, 0, 99] as const;

interface Room {
  width: number;
  /** The height that the light has above the headline and behind it. */
  stage: number;
  pointer: FlowPointer;
}

/**
 * What presses on the glass. A finger always moves over it: the visitor's own
 * while the pointer moves near the light, and an unseen one the rest of the
 * time, so the light never comes to rest.
 */
export function createTouch() {
  const finger = { x: 0, y: 0, vx: 0, vy: 0, press: 0.7, speed: 0 };
  let rings: { x: number; y: number; age: number }[] = [];
  let time = 0;
  let clock = 0;
  let isPlaced = false;
  let ledUntil = 0;
  let led = { x: 0, y: 0 };

  const wander = ({ width, stage }: Room) => ({
    x:
      width *
      (0.8 + 0.09 * Math.sin(time * 0.47) + 0.04 * Math.sin(time * 1.13 + 2)),
    y: stage * (0.2 + 0.12 * Math.sin(time * 0.61 + 1.1)),
    press: 0.75 + 0.3 * Math.sin(time * 0.53 + 0.4),
  });

  const step = (room: Room) => {
    time += STEP;
    const isLed = time < ledUntil;
    const goal = isLed
      ? { ...led, press: room.pointer.down ? 1.9 : 1.05 }
      : wander(room);
    const pull = isLed ? 150 : 12;
    const drag = isLed ? 15 : 7;
    finger.vx += STEP * ((goal.x - finger.x) * pull - finger.vx * drag);
    finger.vy += STEP * ((goal.y - finger.y) * pull - finger.vy * drag);
    finger.speed +=
      STEP * ((goal.press - finger.press) * 50 - finger.speed * 8);
    finger.x += finger.vx * STEP;
    finger.y += finger.vy * STEP;
    finger.press += finger.speed * STEP;
    for (const ring of rings) ring.age += STEP;
  };

  return {
    update(room: Room, seconds: number) {
      const { pointer, stage } = room;
      if (!isPlaced) {
        Object.assign(finger, wander(room));
        isPlaced = true;
      }
      const isNear = (y: number) => y > 0 && y < stage;
      // The light must not gather behind the headline, where it would hide it.
      const hold = (at: { x: number; y: number }, duration: number) => {
        led = { x: at.x, y: Math.min(at.y, stage * 0.5) };
        ledUntil = Math.max(ledUntil, time + duration);
      };
      if (pointer.moved && isNear(pointer.y)) hold(pointer, 4);
      if (!pointer.present) ledUntil = Math.min(ledUntil, time + 1.2);
      for (const press of pointer.presses) {
        if (!isNear(press.y)) continue;
        hold(press, 1.2);
        rings = [...rings, { ...press, age: 0 }].slice(-RINGS);
      }
      clock += seconds;
      while (clock >= STEP) {
        step(room);
        clock -= STEP;
      }
      return {
        finger: [finger.x, finger.y, finger.press],
        rings: Array.from({ length: RINGS }, (_, i) =>
          i < rings.length ? [rings[i].x, rings[i].y, rings[i].age] : FAR_AWAY,
        ),
      };
    },
  };
}
