import { px } from "@tuja/ui/motion/px";
import type { RefObject } from "react";
import { createLightDrawing } from "./create-light-drawing.ts";
import {
  createSnake,
  START_LENGTH,
  type Cell,
  type Heading,
} from "./create-snake.ts";

/**
 * `demo` is the snake that plays by itself until somebody takes it over. A
 * visitor who goes on after `won` is `playing` again, with all projects
 * collected and no end but the snake's own body.
 */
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
const MAX_SPEED = 12;
/** Seconds from the press on "endless" to the first move of the snake. */
const RESUME_WAIT = 0.4;
/** Seconds from that first move to its full speed. */
const RESUME_RAMP = 1;

interface SnakeLook {
  isDark: boolean;
  /** Under reduced motion the snake moves only while somebody plays. */
  isStill: boolean;
}

interface SnakeOptions {
  board: HTMLElement;
  canvas: HTMLCanvasElement;
  food: HTMLElement;
  invitation: RefObject<HTMLElement | null>;
  total: number;
  onChange: (state: { stage: SnakeStage; collected: number }) => void;
}

export function runLightSnake({
  board,
  canvas,
  food,
  invitation,
  total,
  onChange,
}: SnakeOptions) {
  const abort = new AbortController();
  const { signal } = abort;
  const drawing = createLightDrawing(canvas);
  let isDark = false;
  let isStill = true;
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
  let sinceResume = Infinity;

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
        isAlive: stage !== "over",
        seconds,
      },
      size,
      isDark,
      isDark ? "white" : "black",
    );
  };
  const finish = (next: "over" | "won") => {
    endedAt = performance.now();
    if (next === "over") {
      drawing.burst(
        { body: snake.body, previous, progress, isAlive: true, seconds: 0 },
        size,
        isDark,
      );
    } else if (isStill) {
      progress = 1;
    }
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
    change(stage, stage === "demo" ? count % total : count);
    placeFood();
  };
  const speed = () => {
    if (stage === "demo") return DEMO_SPEED;
    const full = Math.min(
      PLAY_SPEED + collected * SPEED_PER_PROJECT,
      MAX_SPEED,
    );
    const ramp = (sinceResume - RESUME_WAIT) / RESUME_RAMP;
    return full * Math.min(Math.max(ramp, 0), 1);
  };
  const isMoving = () =>
    stage === "playing" || (!isStill && (stage === "demo" || stage === "won"));
  const run = (now: number) => {
    const seconds = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    sinceResume += seconds;
    const way = seconds * speed();
    if (stage === "won") {
      // It still comes to the middle of the cell where it ate.
      progress = Math.min(progress + way, 1);
    } else if (stage !== "over" && way > 0) {
      progress += way;
      if (progress >= 1) {
        progress -= 1;
        advance();
      }
    }
    paint(seconds);
    const isBreakingUp = stage === "over" && drawing.hasGrains;
    frame = isMoving() || isBreakingUp ? requestAnimationFrame(run) : 0;
  };
  const updateRunning = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!isOnScreen || document.hidden) return;
    if (stage !== "over" && !isMoving()) {
      progress = 1;
      paint(0);
      return;
    }
    last = performance.now();
    frame = requestAnimationFrame(run);
  };
  const giveBack = () => {
    change("demo", 0);
    updateRunning();
  };
  const start = () => {
    // A visitor takes over the snake where it is, unless it has grown: they have
    // collected nothing yet.
    if (stage !== "demo" || snake.body.length > START_LENGTH) reset();
    sinceResume = Infinity;
    change("playing", 0);
    placeFood();
    updateRunning();
  };
  const goOn = () => {
    snake.resume();
    sinceResume = 0;
    change("playing", collected);
    placeFood();
    updateRunning();
  };

  const sizeObserver = new ResizeObserver(() => {
    const isVisitorsSnake = stage === "playing" || stage === "won";
    if (isVisitorsSnake && board.clientWidth === size.width) return;
    if (isVisitorsSnake) giveBack();
    reset();
    paint(0);
  });
  sizeObserver.observe(board);
  const screenObserver = new IntersectionObserver(
    ([entry]) => {
      isOnScreen = entry.isIntersecting;
      if (!isOnScreen && stage === "playing") giveBack();
      else updateRunning();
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
        giveBack();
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
    /** Starts a game to the last project. */
    start,
    /** Goes on with the snake that has won. */
    goOn,
    setLook(next: SnakeLook) {
      ({ isDark, isStill } = next);
      updateRunning();
    },
    stop() {
      abort.abort();
      cancelAnimationFrame(frame);
      sizeObserver.disconnect();
      screenObserver.disconnect();
    },
  };
}
