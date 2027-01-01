import { px } from "@tuja/ui/motion/px";
import type { RefObject } from "react";
import { createLightDrawing } from "./create-light-drawing.ts";
import {
  createSnake,
  START_LENGTH,
  type Cell,
  type Heading,
} from "./create-snake.ts";

/** `demo` is the snake that plays by itself until somebody takes it over. */
export type SnakeStage = "demo" | "playing" | "over" | "won";

const KEYS: Partial<Record<string, Heading>> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  w: "up",
  s: "down",
  a: "left",
  d: "right",
};
const SWIPE = 18;
const DEMO_SPEED = 6;
const PLAY_SPEED = 7.5;
const SPEED_PER_PROJECT = 0.45;

interface SnakeOptions {
  board: HTMLElement;
  canvas: HTMLCanvasElement;
  food: HTMLElement;
  invitation: RefObject<HTMLElement | null>;
  isDark: boolean;
  /** Under reduced motion the snake waits until somebody plays. */
  isStill: boolean;
  total: number;
  onChange: (state: { stage: SnakeStage; collected: number }) => void;
}

export function runLightSnake({
  board,
  canvas,
  food,
  invitation,
  isDark,
  isStill,
  total,
  onChange,
}: SnakeOptions) {
  const abort = new AbortController();
  const { signal } = abort;
  const drawing = createLightDrawing(canvas);
  let stage: SnakeStage = "demo";
  let collected = 0;
  let size = { width: 0, height: 0, cell: 1, density: 1 };
  let snake = createSnake({ columns: 12, rows: 12 });
  let previous: readonly Cell[] = snake.body;
  let progress = 0;
  let frame = 0;
  let last = 0;
  let isOnScreen = false;
  let endedAt = -Infinity;

  const change = (next: SnakeStage, count: number) => {
    stage = next;
    collected = count;
    onChange({ stage, collected });
  };
  const placeFood = () => {
    const { cell } = size;
    food.style.translate = `${px((snake.food.x + 0.5) * cell)} ${px((snake.food.y + 0.5) * cell)}`;
    food.style.scale = String(cell / 34);
    food.style.visibility =
      stage === "over" || stage === "won" ? "hidden" : "visible";
  };
  const reset = () => {
    const width = board.clientWidth;
    const height = board.clientHeight;
    const target = width < 768 ? 30 : 40;
    const columns = Math.max(10, Math.round(width / target));
    const cell = width / columns;
    const rows = Math.max(8, Math.floor(height / cell));
    // The rows fill the height, so that the snake leaves and comes in at the edge.
    size = {
      width,
      height: rows * cell,
      cell,
      density: Math.min(devicePixelRatio, 2),
    };
    canvas.style.height = px(size.height);
    const words = invitation.current;
    const across = ((words?.offsetWidth ?? 0) + cell * 2.5) / 2;
    const down = ((words?.offsetHeight ?? 0) + cell * 2.5) / 2;
    snake = createSnake({
      columns,
      rows,
      isCovered: ({ x, y }) =>
        stage === "demo" &&
        Math.abs((x + 0.5) * cell - width / 2) < across &&
        Math.abs((y + 0.5) * cell - height / 2) < down,
    });
    previous = snake.body;
    progress = 0;
    placeFood();
  };
  const paint = (seconds: number) => {
    drawing.draw(
      {
        body: snake.body,
        previous,
        progress,
        isAlive: stage === "demo" || stage === "playing",
        seconds,
      },
      size,
      isDark,
      isDark ? "white" : "black",
    );
  };
  const finish = (next: "over" | "won") => {
    endedAt = performance.now();
    drawing.burst(
      { body: snake.body, previous, progress, isAlive: true, seconds: 0 },
      size,
      isDark,
    );
    change(next, collected);
    placeFood();
  };

  const advance = () => {
    if (stage === "demo") snake.steer();
    previous = snake.body;
    const hasEaten = snake.step();
    if (!snake.isAlive) {
      if (stage === "playing") {
        finish("over");
      } else {
        reset();
        change("demo", 0);
      }
      return;
    }
    if (!hasEaten) return;
    const count = collected + 1;
    if (count === total && stage === "playing") {
      collected = count;
      finish("won");
      return;
    }
    change(stage, count % total);
    placeFood();
  };
  const run = (now: number) => {
    const seconds = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    if (stage === "demo" || stage === "playing") {
      progress +=
        seconds *
        (stage === "demo"
          ? DEMO_SPEED
          : PLAY_SPEED + collected * SPEED_PER_PROJECT);
      if (progress >= 1) {
        progress -= 1;
        advance();
      }
    }
    paint(seconds);
    const isMoving = stage === "demo" || stage === "playing";
    frame = isMoving || drawing.hasGrains ? requestAnimationFrame(run) : 0;
  };
  const updateRunning = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!isOnScreen || document.hidden) return;
    if (isStill && stage === "demo") {
      progress = 1;
      paint(0);
      return;
    }
    last = performance.now();
    frame = requestAnimationFrame(run);
  };
  const play = () => {
    if (stage === "playing") return;
    // A visitor takes over the snake where it is, unless it has grown: they have
    // collected nothing yet.
    if (stage !== "demo" || snake.body.length > START_LENGTH) reset();
    change("playing", 0);
    placeFood();
    updateRunning();
  };

  const sizeObserver = new ResizeObserver(() => {
    if (board.clientWidth === size.width && stage === "playing") return;
    reset();
    if (stage === "playing") change("demo", 0);
    paint(0);
  });
  sizeObserver.observe(board);
  const screenObserver = new IntersectionObserver(
    ([entry]) => {
      isOnScreen = entry.isIntersecting;
      if (!isOnScreen && stage === "playing") change("demo", 0);
      updateRunning();
    },
    { threshold: 0.2 },
  );
  screenObserver.observe(board);
  document.addEventListener("visibilitychange", updateRunning, { signal });

  /** A key or a swipe just after the end was still meant for the snake. */
  const isJustOver = (event: Event) => event.timeStamp - endedAt < 900;

  document.addEventListener(
    "keydown",
    (event) => {
      if (isJustOver(event) && KEYS[event.key]) {
        event.preventDefault();
      }
      if (stage !== "playing") return;
      if (event.key === "Escape") {
        change("demo", 0);
        return;
      }
      const heading = KEYS[event.key];
      if (!heading || event.metaKey || event.ctrlKey || event.altKey) return;
      event.preventDefault();
      snake.turn(heading);
    },
    { signal },
  );
  let from: { x: number; y: number } | undefined;
  board.addEventListener(
    "pointerdown",
    (event) => {
      from = { x: event.clientX, y: event.clientY };
    },
    { signal },
  );
  board.addEventListener(
    "pointermove",
    (event) => {
      if (!from || stage !== "playing") return;
      const dx = event.clientX - from.x;
      const dy = event.clientY - from.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      // The finger can stay down and turn again.
      from = { x: event.clientX, y: event.clientY };
      if (Math.abs(dx) > Math.abs(dy)) snake.turn(dx > 0 ? "right" : "left");
      else snake.turn(dy > 0 ? "down" : "up");
    },
    { signal },
  );
  let isForSnake = false;
  board.addEventListener(
    "touchstart",
    (event) => {
      isForSnake = stage === "playing" || isJustOver(event);
    },
    { passive: true, signal },
  );
  board.addEventListener(
    "touchmove",
    (event) => {
      if (isForSnake) event.preventDefault();
    },
    { passive: false, signal },
  );
  for (const type of ["pointerup", "pointercancel"] as const) {
    document.addEventListener(
      type,
      () => {
        from = undefined;
      },
      { signal },
    );
  }

  return {
    play,
    stop() {
      abort.abort();
      cancelAnimationFrame(frame);
      sizeObserver.disconnect();
      screenObserver.disconnect();
    },
  };
}
