import { useEffect, useLayoutEffect, useState } from "react";
import { FLOW_SPRING, flowEngine } from "./create-flow-motion.ts";
import { bindOnceAfter } from "./create-flow-mover.ts";
import { createMotionValue } from "./create-motion-value.ts";
import { MIN_MOVE } from "./play-layout.ts";
import {
  checkFlow,
  placedBlocks,
  planFlow,
  type FlowBlock,
  type PlacedBlock,
} from "./read-flow.ts";

const ownShare = (at: number) => at;

function readBlocks(placed: readonly PlacedBlock[]) {
  for (const { block } of placed) block.place?.();
  return new Map(
    placed.map(({ block, element }) => [
      block,
      element.getBoundingClientRect(),
    ]),
  );
}

interface Before {
  readonly rects: ReadonlyMap<FlowBlock, DOMRect>;
  readonly roots: readonly Element[];
  readonly check: ReturnType<typeof checkFlow>;
}

/**
 * The page before the changes of the next commit. All changes in one commit
 * share it, so a block moves one time, by their sum: the first to play moves
 * the blocks for all.
 */
let pending: Before | null = null;

/** @internal */
export function createFlowChange() {
  const running = new Set<() => void>();

  /**
   * Reads each block before the change. Returns false under reduced motion.
   * With the element that changes as `root`, the development check runs too.
   */
  function capture(root?: Element) {
    const engine = flowEngine();
    if (engine.reducedMotion) return false;
    const roots = [...(pending?.roots ?? []), ...(root ? [root] : [])];
    pending = engine.measure(() => {
      const rects = readBlocks(placedBlocks());
      const check = roots.length === 0 ? null : checkFlow(roots, null);
      check?.capture("closed");
      return { rects, roots, check };
    });
    return true;
  }

  /** Call it in the commit of the change. */
  function play() {
    if (pending === null) return;
    const { rects: before, check } = pending;
    pending = null;
    const engine = flowEngine();
    const placed = placedBlocks();
    const { moves, stretches } = engine.measure(() => {
      const after = readBlocks(placed);
      check?.capture("open");
      for (const { block } of placed) block.surface?.read();
      const plan = planFlow(
        placed,
        (index) => {
          const { block } = placed[index];
          const from = after.get(block);
          const to = before.get(block);
          return from === undefined || to === undefined ? null : { from, to };
        },
        (block, _element, from, to) => {
          const share = block.isCentered ? 0.5 : 0;
          return {
            dx: to.left - from.left + (to.width - from.width) * share,
            dy: to.top - from.top + (to.height - from.height) * share,
          };
        },
        true,
      );
      check?.report(plan.offsets, true);
      return plan;
    });
    const most = Math.max(
      0,
      ...moves.map(({ own }) => Math.hypot(own.dx, own.dy)),
      ...stretches.map(({ openHeight, closedHeight }) =>
        Math.abs(closedHeight - openHeight),
      ),
    );
    if (most < MIN_MOVE) return;

    const value = createMotionValue(engine, 1, {
      spring: FLOW_SPRING,
      precision: MIN_MOVE / most,
    });
    const releases: (() => void)[] = [];
    bindOnceAfter(() => {
      for (const { block, own } of moves) {
        releases.push(block.mover.add({ value, ...own, shareAt: ownShare }));
      }
      for (const { surface, openHeight, closedHeight } of stretches) {
        releases.push(
          surface.stretch({
            share: {
              value,
              dx: 0,
              dy: closedHeight - openHeight,
              shareAt: ownShare,
            },
            openHeight,
            closedHeight,
            clipsBelow: true,
          }),
        );
      }
    });
    const release = () => {
      if (!running.delete(release)) return;
      value.stop();
      bindOnceAfter(() => {
        for (const drop of releases) drop();
      });
    };
    running.add(release);
    void value.to(0).finished.then(release);
  }

  return {
    capture,
    play,
    stop() {
      for (const release of [...running]) release();
    },
  };
}

/**
 * Returns a function that runs `update`, a state change, and moves each
 * `FlowBlock` on the page from where it is shown to its place in the layout
 * that the change commits, as a `Disclosure` does. Each block moves itself with
 * its `translate`. A surface moves its lower edge and hides its new content
 * below that edge. A new change adds its motion to the motion in progress, so
 * nothing jumps. Under reduced motion, nothing moves.
 */
export function useFlowChange(): (update: () => void) => void {
  const [change] = useState(createFlowChange);
  const [changes, setChanges] = useState(0);
  useLayoutEffect(() => {
    change.play();
  }, [change, changes]);
  useEffect(
    () => () => {
      change.stop();
    },
    [change],
  );
  return (update) => {
    if (change.capture()) {
      setChanges((count) => count + 1);
    }
    update();
  };
}
