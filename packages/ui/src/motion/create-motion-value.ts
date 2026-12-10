import { chainedPath } from "./chained-path.ts";
import { registryOf, type MotionEngine } from "./create-motion-engine.ts";
import {
  afterDelay,
  restingPath,
  shiftedPath,
  springPath,
  tweenPath,
  type MotionPath,
  type MotionState,
} from "./spring-path.ts";
import {
  springOf,
  springRoles,
  type Spring,
  type Tween,
} from "./spring-roles.ts";

/**
 * A number that springs toward its targets. It reads its value from the exact
 * path of its spring, so the value is correct at any time, including while a
 * binding plays it on the compositor.
 */
export interface MotionValue {
  get(): number;
  getVelocity(): number;
  /** Where it goes, or where it is at rest. */
  readonly target: number;
  readonly isMoving: boolean;
  /**
   * Puts it at `value`, at rest, with no motion: a drag writes each move
   * with it. The next motion starts at `velocity`, such as the speed of the
   * drag, unless that motion is given a velocity of its own.
   */
  set(value: number, options?: { velocity?: number }): void;
  /**
   * Springs to `target` from where it is, at its current speed. `from`
   * replaces the start position, such as where a moved element shows now, and
   * `velocity` replaces the start speed, such as the speed of a drag at its
   * release. After a `delay`, in seconds, it turns to `target`; until then it
   * keeps its current motion. Under reduced motion, it snaps to `target`, or
   * uses `reduced`, such as a short fade, in place of the spring. A `tween`
   * always replaces the spring, including under reduced motion, such as for a
   * cross-fade. `precision` replaces the value's own for this motion.
   *
   * With `trail`, the value hangs on a leader through the spring `trail.link`.
   * The leader springs to `target`, and the value trails it, as what lies below
   * a panel trails the panel. The leader starts where the value starts, or at
   * `trail.leader`, such as the position of the panel that a row below it
   * trails.
   */
  to(
    target: number,
    options?: {
      spring?: Spring;
      tween?: Tween;
      from?: number;
      velocity?: number;
      delay?: number;
      reduced?: "snap" | Tween;
      precision?: number;
      trail?: { link: Spring; leader?: MotionState };
    },
  ): Motion;
  /** Stops it where it is. */
  stop(): void;
  /** Calls `listener` each frame while it moves, once at rest, and on each `set`. */
  subscribe(listener: (value: number) => void): () => void;
}

/** A motion that `MotionValue.to` started. */
interface Motion {
  /** True when the motion comes to rest at its target, and false when a later motion or `set` replaces it. */
  readonly finished: Promise<boolean>;
}

/**
 * The motion of a value: its path, starting at `start` on the clock of the engine.
 *
 * @internal
 */
interface Plan {
  readonly path: MotionPath;
  readonly start: number;
  /** Whether the motion started under reduced motion. */
  readonly reduced: boolean;
}

/** @internal */
interface PlanWatcher {
  /** The value has a new plan. */
  plan(): void;
  /** The motion of the value came to rest at its target. */
  rest(): void;
}

interface ValueInternals {
  readonly engine: MotionEngine;
  plan(): Plan;
  watch(watcher: PlanWatcher): () => void;
  /** How close to its target the value must be to be at rest. */
  readonly precision: number;
  /** Starts `path` now, as a motion. */
  adopt(path: MotionPath, reduced: boolean): Motion;
}

const internals = new WeakMap<MotionValue, ValueInternals>();

/** @internal */
export function internalsOf(value: MotionValue): ValueInternals {
  const found = internals.get(value);
  if (found === undefined) {
    throw new Error("A motion value must come from createMotionValue.");
  }
  return found;
}

/** @internal */
export function stateAt({ path, start }: Plan, time: number): MotionState {
  return path.at(time - start);
}

/** @internal */
export function endOf({ path, start }: Plan) {
  return start + path.settleTime;
}

/**
 * The default `precision`. It suits a value from 0 to 1, such as a progress or
 * an opacity. A value in px takes 0.5.
 */
const DEFAULT_PRECISION = 1e-3;

/**
 * `precision` is how close to its target, in the value's own units, the value
 * must be to count as at rest.
 */
export function createMotionValue(
  engine: MotionEngine,
  initial: number,
  {
    spring = springOf(springRoles.surface),
    precision = DEFAULT_PRECISION,
  }: { spring?: Spring; precision?: number } = {},
): MotionValue {
  const { loop } = engine;
  const registry = registryOf(engine);
  const watchers = new Set<PlanWatcher>();
  const listeners = new Set<(value: number) => void>();
  let plan: Plan = {
    path: restingPath(initial),
    start: loop.now(),
    reduced: false,
  };
  let settle: ((done: boolean) => void) | null = null;
  let cancelRest: (() => void) | null = null;
  let stopTicking: (() => void) | null = null;

  const isMovingAt = (time: number) => time < endOf(plan);

  function emit(current: number) {
    for (const listener of [...listeners]) listener(current);
  }

  function stopTick() {
    stopTicking?.();
    stopTicking = null;
  }

  function startTick() {
    stopTicking ??= loop.every(tick);
  }

  function tick(time: number) {
    emit(stateAt(plan, time).value);
    if (!isMovingAt(time)) stopTick();
  }

  function rest() {
    cancelRest = null;
    settle?.(true);
    settle = null;
    registry.setMoving(value, false);
    for (const watcher of [...watchers]) watcher.rest();
  }

  const stateNow = () => stateAt(plan, loop.now());

  function replace(next: Plan, isMotion: boolean): Motion {
    cancelRest?.();
    cancelRest = null;
    settle?.(false);
    settle = null;
    plan = next;
    if (isMovingAt(loop.now())) loop.start();
    for (const watcher of [...watchers]) watcher.plan();
    if (isMovingAt(loop.now())) {
      const finished = new Promise<boolean>((resolve) => {
        settle = resolve;
      });
      registry.setMoving(value, true);
      cancelRest = loop.at(endOf(plan), rest);
      if (listeners.size > 0) startTick();
      return { finished };
    }
    stopTick();
    emit(next.path.target);
    if (isMotion) {
      rest();
      return { finished: Promise.resolve(true) };
    }
    registry.setMoving(value, false);
    return { finished: Promise.resolve(false) };
  }

  const value: MotionValue = {
    get: () => stateNow().value,
    getVelocity: () => stateNow().velocity,
    get target() {
      return plan.path.target;
    },
    get isMoving() {
      return isMovingAt(loop.now());
    },
    set(to, { velocity = 0 } = {}) {
      replace(
        { path: restingPath(to, velocity), start: loop.now(), reduced: false },
        false,
      );
    },
    to(
      target,
      {
        spring: own = spring,
        tween,
        from: place,
        velocity,
        delay = 0,
        reduced = "snap",
        precision: near = precision,
        trail,
      } = {},
    ) {
      const state = stateNow();
      const now = loop.now();
      const from = {
        value: place ?? state.value,
        velocity: velocity ?? state.velocity,
      };
      const isReduced = engine.reducedMotion;
      const pathFrom = (start: MotionState) => {
        if (tween !== undefined) return tweenPath(tween, start.value, target);
        if (isReduced) {
          return reduced === "snap"
            ? restingPath(target)
            : tweenPath(reduced, start.value, target);
        }
        if (trail === undefined) return springPath(own, start, target, near);
        const lead = springPath(own, trail.leader ?? start, target, near);
        return chainedPath(trail.link, start, lead, near);
      };
      const delayed = () => {
        const first =
          place === undefined && velocity === undefined
            ? shiftedPath(plan.path, now - plan.start)
            : springPath(spring, from, plan.path.target, precision);
        return afterDelay(first, delay, pathFrom(first.at(delay)));
      };
      const path = delay > 0 ? delayed() : pathFrom(from);
      return replace({ path, start: now, reduced: isReduced }, true);
    },
    stop() {
      value.set(value.get());
    },
    subscribe(listener) {
      listeners.add(listener);
      if (isMovingAt(loop.now())) startTick();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) stopTick();
      };
    },
  };

  internals.set(value, {
    engine,
    precision,
    plan: () => plan,
    watch(watcher) {
      watchers.add(watcher);
      return () => {
        watchers.delete(watcher);
      };
    },
    adopt: (path, reduced) =>
      replace({ path, start: loop.now(), reduced }, true),
  });
  return value;
}
