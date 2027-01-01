import type { Cell } from "./create-snake.ts";

type Rgb = readonly [number, number, number];

/** The colours of the light on the first screen, from the tail to the head. */
const SPECTRUM: Record<"light" | "dark", readonly Rgb[]> = {
  dark: [
    [52, 40, 255],
    [128, 48, 255],
    [255, 44, 170],
    [255, 58, 92],
  ],
  light: [
    [70, 60, 255],
    [140, 70, 255],
    [255, 60, 190],
    [255, 40, 90],
  ],
};
const SAMPLES_PER_CELL = 7;
/** Samples that take one colour. */
const RIBBON_CHUNK = 4;
/** Samples from one spot of the glow to the next. */
const GLOW_STEP = 3;
/** Most grains that a long snake breaks into. */
const BURST_GRAINS = 3000;
/** How the glow falls off from its middle to its edge. */
const GLOW_FALL = [
  [0, 1],
  [0.25, 0.72],
  [0.5, 0.3],
  [0.75, 0.07],
  [1, 0],
] as const;

interface Grain {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  span: number;
  size: number;
  color: string;
}

export interface LightFrame {
  body: readonly Cell[];
  /** The body before the last step, which this frame comes from. */
  previous: readonly Cell[];
  /** From 0 to 1, how far the snake has come from `previous` to `body`. */
  progress: number;
  isAlive: boolean;
  seconds: number;
}

interface Size {
  width: number;
  height: number;
  cell: number;
  density: number;
}

function mix(colors: readonly Rgb[], at: number): Rgb {
  const place = Math.min(Math.max(at, 0), 0.9999) * (colors.length - 1);
  const index = Math.floor(place);
  const t = place - index;
  const [from, to] = [colors[index], colors[index + 1]];
  return [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
    from[2] + (to[2] - from[2]) * t,
  ];
}

const css = (color: Rgb) => `rgb(${color.map(Math.round).join(" ")})`;

/** A long snake crosses many edges, and most of it lies outside each of its copies. */
const isInView = ({ x, y }: Cell, { width, height }: Size, margin: number) =>
  x > -margin && y > -margin && x < width + margin && y < height + margin;

/** Points along the middle of the snake from its tail to its head, with round corners. */
function traceBody(
  { body, previous, progress }: LightFrame,
  { cell }: Size,
): Cell[] {
  const centre = ({ x, y }: Cell) => ({
    x: (x + 0.5) * cell,
    y: (y + 0.5) * cell,
  });
  const between = (a: Cell, b: Cell, t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const tail = previous.at(-1) ?? body[body.length - 1];
  const isGrowing = body.length > previous.length;
  const joints = [...body].reverse().map(centre);
  if (!isGrowing) joints.unshift(centre(tail));
  const last = joints.length - 1;
  joints[last] = between(joints[last - 1], joints[last], progress);
  if (!isGrowing) joints[0] = between(joints[0], joints[1], progress);

  const points: Cell[] = [joints[0]];
  let from = joints[0];
  for (let i = 1; i < last; i++) {
    const to = between(joints[i], joints[i + 1], 0.5);
    for (let s = 1; s <= SAMPLES_PER_CELL; s++) {
      const t = s / SAMPLES_PER_CELL;
      points.push(
        between(between(from, joints[i], t), between(joints[i], to, t), t),
      );
    }
    from = to;
  }
  points.push(joints[last]);
  return points;
}

interface RibbonLook {
  size: Size;
  colors: readonly Rgb[];
  isDark: boolean;
  time: number;
}

/**
 * Strokes the body as a ribbon that turns about its own length, as the folds of
 * the caustic do: two bright edges with a thin veil between them. Where the
 * ribbon stands on its edge, they cross and burn white.
 */
function strokeRibbon(
  context: CanvasRenderingContext2D,
  points: readonly Cell[],
  copies: readonly Cell[],
  { size, colors, isDark, time }: RibbonLook,
) {
  const { cell } = size;
  const last = points.length - 1;
  const edges = points.map((point, i) => {
    const before = points[Math.max(i - 1, 0)];
    const after = points[Math.min(i + 1, last)];
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
    const t = i / last;
    const fromHead = (last - i) / SAMPLES_PER_CELL;
    const turn = Math.cos(fromHead * 0.95 + time * 2.6);
    const taper = Math.min(1, fromHead * 0.9 + 0.12) * (0.25 + 0.75 * t);
    const half = cell * 0.46 * turn * taper;
    return {
      ...point,
      nx: (-(after.y - before.y) / length) * half,
      ny: ((after.x - before.x) / length) * half,
      flat: Math.abs(turn),
    };
  });
  const threads = Math.ceil(cell * 0.62);
  context.globalCompositeOperation = isDark ? "lighter" : "source-over";
  // Round ends would overlap from chunk to chunk and leave a row of beads.
  context.lineCap = "butt";
  context.lineJoin = "round";
  for (let from = 0; from < last; from += RIBBON_CHUNK) {
    const to = Math.min(from + RIBBON_CHUNK, last);
    const t = (from + to) / 2 / last;
    const [r, g, b] = mix(colors, t);
    const { flat } = edges[Math.floor((from + to) / 2)];
    const fade = 0.35 + 0.65 * t;
    const shown = copies.filter((copy) =>
      isInView(
        { x: points[from].x + copy.x, y: points[from].y + copy.y },
        size,
        cell * 1.5,
      ),
    );
    if (shown.length === 0) continue;
    for (let thread = 0; thread <= threads; thread++) {
      const across = (thread / threads) * 2 - 1;
      const edge = Math.abs(across) ** 7;
      const veil = isDark ? 0.1 : 0.13;
      const white = isDark ? edge * (1 - flat * 0.75) * 0.8 : 0;
      context.globalAlpha = Math.min(1, veil + edge * 0.95) * fade;
      context.strokeStyle = css([
        r + (255 - r) * white,
        g + (255 - g) * white,
        b + (255 - b) * white,
      ]);
      context.lineWidth = 1.1 + edge * 1.1;
      context.beginPath();
      for (const copy of shown) {
        for (let i = from; i <= to; i++) {
          const { x, y, nx, ny } = edges[i];
          const place = [
            x + nx * across + copy.x,
            y + ny * across + copy.y,
          ] as const;
          if (i === from) context.moveTo(...place);
          else context.lineTo(...place);
        }
      }
      context.stroke();
    }
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = "source-over";
}

/** The soft light around the body. */
function shine(
  context: CanvasRenderingContext2D,
  points: readonly Cell[],
  copies: readonly Cell[],
  { size, colors, isDark }: Omit<RibbonLook, "time">,
) {
  const radius = size.cell * 1.5;
  const strength = isDark ? 0.13 : 0.06;
  context.globalCompositeOperation = isDark ? "lighter" : "source-over";
  for (let i = 0; i < points.length; i += GLOW_STEP) {
    const t = i / points.length;
    const color = mix(colors, t).map(Math.round).join(" ");
    for (const copy of copies) {
      const x = points[i].x + copy.x;
      const y = points[i].y + copy.y;
      if (!isInView({ x, y }, size, radius)) continue;
      const light = context.createRadialGradient(x, y, 0, x, y, radius);
      for (const [stop, share] of GLOW_FALL) {
        const alpha = strength * share * (0.4 + 0.6 * t);
        light.addColorStop(stop, `rgb(${color} / ${alpha.toFixed(4)})`);
      }
      context.fillStyle = light;
      context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
  }
  context.globalCompositeOperation = "source-over";
}

/**
 * Draws the snake as a beam of the caustic light from the first screen: a deep
 * colour that runs from blue to crimson, a glow on the dots of the board, and
 * loose grains at its side.
 */
export function createLightDrawing(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  const beam = document.createElement("canvas");
  const beamContext = beam.getContext("2d");
  let grains: Grain[] = [];
  let time = 0;

  const scatter = (point: Cell, color: string, force: number) => {
    const angle = Math.random() * Math.PI * 2;
    const speed = force * (0.2 + Math.random());
    grains.push({
      ...point,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0,
      span: 0.5 + Math.random() * 0.9,
      size: 0.6 + Math.random() * 1.1,
      color,
    });
  };

  return {
    /** Breaks the beam into grains. */
    burst(frame: LightFrame, size: Size, isDark: boolean) {
      const colors = SPECTRUM[isDark ? "dark" : "light"];
      const points = traceBody(frame, size);
      const perPoint = Math.min(9, Math.ceil(BURST_GRAINS / points.length));
      points.forEach((point, i) => {
        const color = css(mix(colors, i / points.length));
        for (let n = 0; n < perPoint; n++) scatter(point, color, 90);
      });
    },
    draw(frame: LightFrame, size: Size, isDark: boolean, dot: string) {
      if (!context || !beamContext) return;
      const { width, height, cell, density } = size;
      time += frame.seconds;
      const colors = SPECTRUM[isDark ? "dark" : "light"];
      for (const target of [canvas, beam]) {
        const w = Math.max(1, Math.round(width * density));
        const h = Math.max(1, Math.round(height * density));
        if (target.width !== w || target.height !== h) {
          target.width = w;
          target.height = h;
        }
      }
      context.setTransform(density, 0, 0, density, 0, 0);
      context.clearRect(0, 0, width, height);

      const path = traceBody(frame, size);
      const head = path[path.length - 1];
      // The body counts past the edges. Bring its head onto the board, and draw
      // it once more for each edge that it crosses.
      const shiftX = -Math.floor(head.x / width) * width;
      const shiftY = -Math.floor(head.y / height) * height;
      const points = path.map(({ x, y }) => ({ x: x + shiftX, y: y + shiftY }));
      const reach = (values: number[], span: number) => {
        const low = Math.floor((Math.min(...values) - cell) / span);
        const high = Math.floor((Math.max(...values) + cell) / span);
        return Array.from(
          { length: high - low + 1 },
          (_, i) => -(low + i) * span,
        );
      };
      const copies = reach(
        points.map(({ x }) => x),
        width,
      ).flatMap((x) =>
        reach(
          points.map(({ y }) => y),
          height,
        ).map((y) => ({ x, y })),
      );

      beamContext.setTransform(density, 0, 0, density, 0, 0);
      beamContext.clearRect(0, 0, width, height);
      if (frame.isAlive) {
        strokeRibbon(beamContext, points, copies, {
          size,
          colors,
          isDark,
          time,
        });
        for (let n = 0; n < 2; n++) {
          const i = Math.floor(Math.random() * points.length);
          const { x, y } = points[i];
          const loose = () => (Math.random() - 0.5) * cell;
          scatter(
            { x: x + loose(), y: y + loose() },
            css(mix(colors, i / points.length)),
            20,
          );
        }
      }

      if (frame.isAlive) {
        shine(context, points, copies, { size, colors, isDark });
      }

      // The dots of the board show through where the light falls on them.
      const columns = Math.round(width / cell);
      const rows = Math.round(height / cell);
      const near = points.filter((_, i) => i % SAMPLES_PER_CELL === 0);
      context.fillStyle = dot;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < columns; x++) {
          const at = { x: (x + 0.5) * cell, y: (y + 0.5) * cell };
          let nearest = Infinity;
          if (frame.isAlive) {
            for (const point of near) {
              let dx = Math.abs(point.x - at.x) % width;
              let dy = Math.abs(point.y - at.y) % height;
              dx = Math.min(dx, width - dx);
              dy = Math.min(dy, height - dy);
              nearest = Math.min(nearest, dx * dx + dy * dy);
            }
          }
          const lit = Math.exp(-nearest / (cell * cell * 5));
          context.globalAlpha = 0.13 + 0.6 * lit;
          context.beginPath();
          context.arc(at.x, at.y, 1 + 0.7 * lit, 0, Math.PI * 2);
          context.fill();
        }
      }
      context.globalAlpha = 1;
      context.drawImage(beam, 0, 0, width, height);

      grains = grains.filter((grain) => grain.life < grain.span);
      for (const grain of grains) {
        grain.life += frame.seconds;
        grain.x += grain.vx * frame.seconds;
        grain.y += grain.vy * frame.seconds;
        const drag = Math.exp(-2.2 * frame.seconds);
        grain.vx *= drag;
        grain.vy *= drag;
        context.globalAlpha = Math.max(0, 1 - grain.life / grain.span);
        context.fillStyle = grain.color;
        context.fillRect(grain.x, grain.y, grain.size, grain.size);
      }
      context.globalAlpha = 1;
    },
    get hasGrains() {
      return grains.length > 0;
    },
  };
}
