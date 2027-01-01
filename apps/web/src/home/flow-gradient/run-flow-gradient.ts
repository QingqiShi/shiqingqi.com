import type { createFlowGradientRenderer } from "./create-flow-gradient-renderer";

type Rgb = [number, number, number];

/** Normalised RGB. The background must equal the page background. */
export interface FlowColors {
  top: Rgb;
  bottom: Rgb;
  altTop: Rgb;
  altBottom: Rgb;
  background: Rgb;
}

export interface FlowPointer {
  /** CSS pixels from the top left of the canvas. */
  x: number;
  y: number;
  present: boolean;
  down: boolean;
  /** Whether it moved since the last frame. */
  moved: boolean;
  /** The presses since the last frame, also those of a touch. */
  presses: { x: number; y: number }[];
}

export interface FlowFrame {
  /** Seconds that the light has moved, and those since the last frame. */
  time: number;
  seconds: number;
  /** CSS pixels. */
  width: number;
  height: number;
  /** Where the first screen starts. The canvas above it is behind the status bar. */
  screenTop: number;
  /** Canvas pixels for each CSS pixel. */
  density: number;
  /** From 0 to 1 while the light comes on. */
  power: number;
  colors: FlowColors;
  isDark: boolean;
  pointer: FlowPointer;
}

interface FlowOptions {
  getColors: () => { colors: FlowColors; isDark: boolean };
  getScreenTop: () => number;
  /** Draws one finished picture that does not move. */
  isStill: boolean;
}

const MAX_DENSITY = 2;
/** Skips every other frame of a 120 Hz screen, to spare the battery. */
const MIN_FRAME_SECONDS = 0.01;
/** A moment at which the light has a good shape, to start from or to hold. */
const START_TIME = 3;

export function runFlowGradient(
  canvas: HTMLCanvasElement,
  renderer: NonNullable<ReturnType<typeof createFlowGradientRenderer>>,
  { getColors, getScreenTop, isStill }: FlowOptions,
) {
  const abort = new AbortController();
  const pointer: FlowPointer = {
    x: 0,
    y: 0,
    present: false,
    down: false,
    moved: false,
    presses: [],
  };
  let time = START_TIME;
  let lastTimestamp: number | undefined;
  let animationId = 0;
  let isOnScreen = true;

  const draw = (seconds = 0) => {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const density = Math.min(window.devicePixelRatio, MAX_DENSITY);
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    time += seconds;
    renderer.render({
      time,
      seconds,
      width,
      height,
      screenTop: getScreenTop(),
      density,
      power: isStill ? 1 : 1 - Math.exp((START_TIME - time) * 2),
      pointer,
      ...getColors(),
    });
    pointer.moved = false;
    pointer.presses = [];
  };

  const handleFrame = (timestamp: number) => {
    animationId = requestAnimationFrame(handleFrame);
    const seconds = (timestamp - (lastTimestamp ?? timestamp)) / 1000;
    if (lastTimestamp !== undefined && seconds < MIN_FRAME_SECONDS) return;
    lastTimestamp = timestamp;
    draw(Math.min(seconds, 1 / 20));
  };

  const updateRunning = () => {
    cancelAnimationFrame(animationId);
    lastTimestamp = undefined;
    if (!isStill && isOnScreen && !document.hidden) {
      animationId = requestAnimationFrame(handleFrame);
    }
  };

  const sizeObserver = new ResizeObserver(() => {
    draw();
  });
  sizeObserver.observe(canvas);
  const screenObserver = new IntersectionObserver((entries) => {
    isOnScreen = entries.at(-1)?.isIntersecting ?? true;
    updateRunning();
  });
  screenObserver.observe(canvas);

  if (!isStill) {
    // The page's content lies over the canvas, so the canvas itself gets no
    // pointer events.
    const options = { signal: abort.signal, passive: true };
    const place = (event: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      pointer.x = event.clientX - box.left;
      pointer.y = event.clientY - box.top;
    };
    const handleRelease = () => {
      pointer.down = false;
    };
    document.addEventListener("visibilitychange", updateRunning, options);
    document.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType !== "mouse") return;
        place(event);
        pointer.present = true;
        pointer.moved = true;
      },
      options,
    );
    document.addEventListener(
      "pointerdown",
      (event) => {
        const isMouse = event.pointerType === "mouse";
        if (isMouse && event.button !== 0) return;
        place(event);
        pointer.down = isMouse;
        pointer.presses.push({ x: pointer.x, y: pointer.y });
      },
      options,
    );
    document.addEventListener("pointerup", handleRelease, options);
    document.addEventListener("pointercancel", handleRelease, options);
    document.documentElement.addEventListener(
      "pointerleave",
      () => {
        pointer.present = false;
      },
      options,
    );
  }

  return {
    redraw: () => {
      draw();
    },
    stop() {
      cancelAnimationFrame(animationId);
      sizeObserver.disconnect();
      screenObserver.disconnect();
      abort.abort();
    },
  };
}
