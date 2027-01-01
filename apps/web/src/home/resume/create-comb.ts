const STIFFNESS = 1700;
const DAMPING = 13;
/** The speed of a hard pluck, in radians a second. */
const HARD_PLUCK = 42;
const MAX_ANGLE = 1.05;
const STEP = 1 / 240;

interface Tooth {
  lines: SVGLineElement[];
  svg: SVGSVGElement;
  month: number;
  /** Its place and its length, in the units of the drawing. */
  y: number;
  length: number;
  angle: number;
  speed: number;
  plucks: { at: number; speed: number }[];
}

/**
 * The marks of the ruler as the teeth of a comb. What passes over them bends
 * them, and they spring back. Strengths are from -1 to 1, and a positive one
 * bends the tips down.
 */
export function createComb(root: HTMLElement) {
  const teeth = new Map<number, Tooth>();
  for (const line of root.querySelectorAll<SVGLineElement>(
    "line[data-month]",
  )) {
    const month = Number(line.dataset.month);
    const known = teeth.get(month);
    if (known) {
      known.lines.push(line);
      continue;
    }
    if (!line.ownerSVGElement) continue;
    teeth.set(month, {
      lines: [line],
      svg: line.ownerSVGElement,
      month,
      y: line.y2.baseVal.value,
      length: 1 - line.x1.baseVal.value,
      angle: 0,
      speed: 0,
      plucks: [],
    });
  }
  let frame = 0;
  let last = 0;
  let shape = 1;

  /** The height of a month over the width of the drawing. Both are 1 in its own units. */
  const measure = () => {
    const svg = teeth.values().next().value?.svg;
    if (!svg) return;
    shape = svg.clientHeight / svg.viewBox.baseVal.height / svg.clientWidth;
  };
  const draw = (tooth: Tooth) => {
    const x = String(1 - Math.cos(tooth.angle) * tooth.length);
    const y = String(tooth.y + (Math.sin(tooth.angle) * tooth.length) / shape);
    for (const line of tooth.lines) {
      line.setAttribute("x1", x);
      line.setAttribute("y1", y);
    }
  };
  const run = (now: number) => {
    const seconds = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    let isMoving = false;
    for (const tooth of teeth.values()) {
      tooth.plucks = tooth.plucks.filter(({ at, speed }) => {
        if (at > now) return true;
        tooth.speed += speed;
        return false;
      });
      const isStill =
        Math.abs(tooth.angle) < 0.004 && Math.abs(tooth.speed) < 0.1;
      if (isStill && tooth.angle === 0) {
        isMoving ||= tooth.plucks.length > 0;
        continue;
      }
      if (isStill) {
        tooth.angle = 0;
        tooth.speed = 0;
      }
      for (let time = 0; time < seconds; time += STEP) {
        tooth.speed +=
          (-STIFFNESS * tooth.angle - DAMPING * tooth.speed) * STEP;
        tooth.angle += tooth.speed * STEP;
      }
      tooth.angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, tooth.angle));
      draw(tooth);
      isMoving = true;
    }
    frame = isMoving ? requestAnimationFrame(run) : 0;
  };
  const start = () => {
    if (frame) return;
    measure();
    last = performance.now();
    frame = requestAnimationFrame(run);
  };

  return {
    /** Something runs over the marks from one month to another. */
    sweep(from: number, to: number, seconds: number, strength: number) {
      const now = performance.now();
      const low = Math.min(from, to);
      const high = Math.max(from, to);
      for (const tooth of teeth.values()) {
        if (tooth.month < low || tooth.month >= high) continue;
        const way = (tooth.month - from) / (to - from);
        tooth.plucks.push({
          at: now + way * seconds * 1000,
          speed: strength * HARD_PLUCK * (1 - way * 0.5),
        });
      }
      start();
    },
    /** A pointer crosses the marks between two heights on the screen. */
    brush(from: number, to: number, strength: number) {
      const tops = new Map<SVGSVGElement, { top: number; unit: number }>();
      for (const tooth of teeth.values()) {
        let place = tops.get(tooth.svg);
        if (!place) {
          const { top, height } = tooth.svg.getBoundingClientRect();
          place = { top, unit: height / tooth.svg.viewBox.baseVal.height };
          tops.set(tooth.svg, place);
        }
        const y = place.top + tooth.y * place.unit;
        if (y <= Math.min(from, to) || y > Math.max(from, to)) continue;
        tooth.speed += strength * HARD_PLUCK;
      }
      start();
    },
    stop() {
      cancelAnimationFrame(frame);
    },
  };
}

export type Comb = ReturnType<typeof createComb>;
