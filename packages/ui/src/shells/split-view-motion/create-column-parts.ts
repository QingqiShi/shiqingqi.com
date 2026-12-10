import type { MotionEngine } from "../../motion/create-motion-engine.ts";
import type { MotionValue } from "../../motion/create-motion-value.ts";
import { opaqueFillOf } from "../../motion/fly-shared.ts";
import { rectIn } from "../../motion/play-layout.ts";
import {
  createDetail,
  createOffset,
  type Detail,
  type Offset,
  type Riding,
} from "./create-detail.ts";
import { createFade } from "./create-fade.ts";
import { createPush, type Push } from "./create-push.ts";
import { SELECTOR } from "./is-view-stacked.ts";
import { CROSS_FADE, keepMoving } from "./show.ts";
import type { Part, SplitViewChange } from "./types.ts";

/** The right edge, in px, of the box that holds `column`, minus its end padding. */
function innerEndOf(column: HTMLElement) {
  const columns = column.parentElement;
  if (columns === null) return column.getBoundingClientRect().right;
  const paddingEnd =
    Number.parseFloat(getComputedStyle(columns).paddingInlineEnd) || 0;
  return columns.getBoundingClientRect().right - paddingEnd;
}

/** The gap, in px, between `column` and the column before it. */
function gapBefore(column: HTMLElement) {
  const columns = column.parentElement;
  if (columns === null) return 0;
  return Number.parseFloat(getComputedStyle(columns).columnGap) || 0;
}

/**
 * The sidebar that the user can collapse, when it shows beside `box`, the
 * box of the content, and otherwise null. It reads the layout.
 */
function ridingOf(view: HTMLElement, box: DOMRect): Riding | null {
  const column = view.querySelector<HTMLElement>(SELECTOR.sidebar);
  if (column?.dataset.splitViewCollapses === undefined) return null;
  const sidebar = column.getBoundingClientRect();
  if (sidebar.width <= 0) return null;
  const isCollapsed = column.dataset.splitViewCollapses === "collapsed";
  const button = column.querySelector<HTMLElement>(SELECTOR.toggle);
  const room = column.querySelector<HTMLElement>(SELECTOR.toggleRoom);
  const line = room?.parentElement?.getBoundingClientRect();
  const at = button?.getBoundingClientRect();
  return {
    column,
    base: isCollapsed ? box.left - sidebar.right : 0,
    travel: sidebar.width,
    toggle:
      button == null ||
      room == null ||
      line === undefined ||
      at === undefined ||
      at.width <= 0
        ? null
        : {
            element: button,
            open: room.getBoundingClientRect().left - at.left,
            away: line.left - at.left,
          },
  };
}

/** @internal */
interface ColumnParts {
  readonly push: Push | null;
  readonly slide: MotionValue | null;
  slideNow(): number;
  liftNow(): number;
  stopAwaitingPop(): void;
  clearAwaitingPop(): void;
  dropResting(): void;
  dropAll(keep: Push | null): void;
  playReduced(change: SplitViewChange, isSwiped: boolean): void;
  planContent(
    change: SplitViewChange,
    presentation: "columns" | "stacked",
  ): () => void;
  planDetail(kind: SplitViewChange["detail"]): () => void;
  planOffset(
    content: HTMLElement | null,
    box: DOMRect | null,
    dx: number,
    dy: number,
    isViewMoved: boolean,
  ): () => void;
  beginSwipe(): boolean;
  drag(progress: number): void;
  release(pop: boolean, velocity: number): boolean;
}

/** @internal */
export function createColumnParts(
  engine: MotionEngine,
  view: HTMLElement,
): ColumnParts {
  let push: Push | null = null;
  let detail: Detail | null = null;
  let offset: Offset | null = null;
  let fades: Part[] = [];
  /** After a released swipe back, the screen stays out until the view pops it. */
  let awaitingPop: ReturnType<typeof setTimeout> | undefined;

  function slideNow() {
    return offset?.x.get() ?? 0;
  }

  function liftNow() {
    return offset?.liftNow() ?? 0;
  }

  function stopAwaitingPop() {
    if (awaitingPop === undefined) return;
    clearTimeout(awaitingPop);
    awaitingPop = undefined;
    if (push !== null && !push.isMoving()) {
      push.drop();
      push = null;
    }
  }

  function dropResting() {
    if (push !== null && !push.isMoving()) {
      if (awaitingPop === undefined) {
        push.drop();
        push = null;
      } else {
        // A fade that ends removes the styles it wrote, including those that
        // the push waiting for the pop wrote. So the push writes its pose
        // again.
        push.progress.set(push.progress.get());
      }
    }
    if (detail !== null && !detail.isMoving()) {
      detail.drop();
      detail = null;
    }
    if (offset !== null && !offset.isMoving()) {
      offset.drop();
      offset = null;
    }
    fades = fades.filter(keepMoving);
  }

  function dropAll(keep: Push | null) {
    if (push !== keep) push?.drop();
    detail?.drop();
    offset?.drop();
    for (const part of fades) {
      part.drop();
    }
    push = keep;
    detail = null;
    offset = null;
    fades = [];
  }

  function playReduced(change: SplitViewChange, isSwiped: boolean) {
    const content = view.querySelector<HTMLElement>(SELECTOR.content);
    const column = view.querySelector<HTMLElement>(SELECTOR.detail);
    const fadeOut = (element: HTMLElement | null | undefined) => {
      if (element != null) fades.push(createFade(engine, element, "out"));
    };
    const pageOf = (role: "under" | "current" | "leaving") =>
      content?.querySelector<HTMLElement>(SELECTOR.page(role));
    const stackRoot = view.querySelector<HTMLElement>(SELECTOR.stackRoot);
    if (change.content === "push") {
      if (change.stackRoot === null) {
        fadeOut(pageOf("under") ?? pageOf("leaving"));
      } else {
        const front =
          change.stackRoot === "front" ? stackRoot : pageOf("current");
        if (front != null) fades.push(createFade(engine, front, "in"));
      }
    } else if (change.content === "pop") {
      if (!isSwiped) {
        fadeOut(change.stackRoot === "front" ? stackRoot : pageOf("leaving"));
      }
    } else if (
      change.content === "swap" &&
      stackRoot?.dataset.splitViewStack !== "root"
    ) {
      fadeOut(pageOf("leaving"));
    }
    // A sidebar that the user collapses must not fade out, because its button
    // is in it and shows at its new place.
    const sidebar = view.querySelector<HTMLElement>(SELECTOR.sidebar);
    if (change.sidebar === "in" && sidebar !== null) {
      fades.push(createFade(engine, sidebar, "in"));
    }
    if (change.detail === "in" && column !== null) {
      fades.push(createFade(engine, column, "in"));
    } else if (change.detail === "out") {
      fadeOut(column);
    } else if (change.detail === "swap") {
      fadeOut(column?.querySelector<HTMLElement>(SELECTOR.page("leaving")));
    }
  }

  // Each `plan*` function reads the layout while the motion is at its layout
  // pose, and returns the function that starts the motion once all the reads
  // are done.
  const noStart = () => {};

  function planContent(
    { content: change, swapDepth, stackRoot: rootPart }: SplitViewChange,
    presentation: "columns" | "stacked",
  ) {
    if (change === null) return noStart;
    const content = view.querySelector<HTMLElement>(SELECTOR.content);
    if (content === null) return noStart;
    const under = content.querySelector<HTMLElement>(SELECTOR.page("under"));
    const current = content.querySelector<HTMLElement>(
      SELECTOR.page("current"),
    );
    const leaving = content.querySelector<HTMLElement>(
      SELECTOR.page("leaving"),
    );
    if (current === null) return noStart;
    const stackRoot = view.querySelector<HTMLElement>(SELECTOR.stackRoot);
    const isBesideRoot = stackRoot !== null && presentation === "columns";
    const kind =
      change === "swap" && isBesideRoot && swapDepth !== null
        ? swapDepth
        : change;
    if (kind === "swap") {
      if (leaving === null) return noStart;
      // When the sidebar shows as the root of the stack, this swap comes on the
      // way back to the list. When the user presses the back link, the depth
      // drops at once, and the pop starts to slide the content page out over
      // the sidebar. The router delivers the list's page only afterwards, at
      // the same depth, so the view sees a swap. The page that leaves is still
      // sliding out and must stay in front of the sidebar until it is gone, so
      // the swap does not fade it out or make the new page the one that slides.
      if (stackRoot?.dataset.splitViewStack === "root" && !isBesideRoot) {
        return noStart;
      }
      return () => {
        if (push?.front === leaving) push.setFront(current);
        fades.push(createFade(engine, leaving, "out"));
      };
    }
    // Beside the content, the sidebar plays no part in the motion: the content
    // pages move over each other in their column.
    const part = isBesideRoot ? null : rootPart;
    let back: HTMLElement | null;
    let front: HTMLElement | null;
    if (part === "front") {
      front = stackRoot;
      back = kind === "push" ? (leaving ?? current) : current;
    } else if (part === "back") {
      back = stackRoot;
      front = kind === "push" ? current : (leaving ?? current);
    } else {
      back = kind === "push" ? (under ?? leaving) : current;
      front = kind === "push" ? current : leaving;
    }
    // The depth can change while the content column keeps its page, as when
    // the user opens a destination from the list's URL and the router has not
    // loaded it yet. Beside the sidebar, no page then comes or goes, so nothing
    // moves until the router delivers the new page.
    if (front === null || (isBesideRoot && back === null)) return noStart;
    const target = kind === "push" ? 1 : 0;
    const running = push;
    if (
      running !== null &&
      running.front === front &&
      (running.back === back || running.back === null)
    ) {
      return () => {
        running.setBack(back);
        running.progress.to(target);
      };
    }
    running?.drop();
    push = null;
    const rect = rectIn(content, view.getBoundingClientRect());
    const fill = opaqueFillOf(isBesideRoot ? content : (stackRoot ?? content));
    return () => {
      push = createPush(
        engine,
        back,
        front,
        rect,
        presentation,
        fill,
        1 - target,
        false,
        stackRoot !== null,
      );
      push.progress.to(target);
    };
  }

  function planDetail(kind: SplitViewChange["detail"]) {
    if (kind === null) return noStart;
    const column = view.querySelector<HTMLElement>(SELECTOR.detail);
    if (column === null) return noStart;
    if (kind === "swap") {
      const leaving = column.querySelector<HTMLElement>(
        SELECTOR.page("leaving"),
      );
      return () => {
        if (leaving !== null) fades.push(createFade(engine, leaving, "out"));
      };
    }
    const target = kind === "in" ? 1 : 0;
    const running = detail;
    if (running !== null && running.column === column) {
      return () => {
        running.progress.to(target);
      };
    }
    running?.drop();
    detail = null;
    // The column moves by its width plus the gap before it, so that it leaves
    // the view and the content keeps the gap.
    const width = column.getBoundingClientRect().width + gapBefore(column);
    const fill = opaqueFillOf(column);
    return () => {
      detail = createDetail(engine, column, width, fill, 1 - target);
      detail.progress.to(target);
    };
  }

  function planOffset(
    content: HTMLElement | null,
    box: DOMRect | null,
    dx: number,
    dy: number,
    isViewMoved: boolean,
  ) {
    if (content === null || box === null) return noStart;
    const velocity = offset?.x.getVelocity() ?? 0;
    offset?.drop();
    offset = null;
    const column = view.querySelector<HTMLElement>(SELECTOR.detail);
    const edge =
      column === null
        ? 0
        : column.getBoundingClientRect().left - box.right - gapBefore(column);
    const room = column === null ? 0 : innerEndOf(column) - box.right;
    const fill = opaqueFillOf(content);
    const columnFill = column === null ? null : opaqueFillOf(column);
    const riding = ridingOf(view, box);
    const padded =
      Math.abs(dy) < 0.5
        ? null
        : (content
            .querySelector(SELECTOR.page("current"))
            ?.querySelector<HTMLElement>(SELECTOR.padded) ?? null);
    return () => {
      const beside =
        column !== null && detail?.column === column && detail.isMoving()
          ? { detail, edge, room }
          : null;
      if (beside === null && Math.abs(dx) < 0.5) return;
      offset = createOffset(
        engine,
        content,
        dx,
        velocity,
        fill,
        beside,
        beside === null ? riding : null,
        padded === null ? null : { element: padded, dy },
        {
          frame: isViewMoved ? content.parentElement : null,
          detail:
            column === null || columnFill === null || beside !== null
              ? null
              : { column, fill: columnFill },
        },
      );
    };
  }

  return {
    get push() {
      return push;
    },
    get slide() {
      return offset?.x ?? null;
    },
    slideNow,
    liftNow,
    stopAwaitingPop,
    clearAwaitingPop() {
      clearTimeout(awaitingPop);
      awaitingPop = undefined;
    },
    dropResting,
    dropAll,
    playReduced,
    planContent,
    planDetail,
    planOffset,

    beginSwipe() {
      const content = view.querySelector<HTMLElement>(SELECTOR.content);
      const front = content?.querySelector<HTMLElement>(
        SELECTOR.page("current"),
      );
      if (content == null || front == null) return false;
      if (push?.isFadingOut === true) return false;
      const stackRoot = view.querySelector<HTMLElement>(SELECTOR.stackRoot);
      const back =
        stackRoot ?? content.querySelector<HTMLElement>(SELECTOR.page("under"));
      if (push === null || push.front !== front) {
        push?.drop();
        push = createPush(
          engine,
          back,
          front,
          rectIn(content, view.getBoundingClientRect()),
          "stacked",
          opaqueFillOf(stackRoot ?? content),
          1,
          engine.reducedMotion,
          stackRoot !== null,
        );
      }
      push.progress.stop();
      return true;
    },

    drag(progress) {
      push?.progress.set(progress);
    },

    release(pop, velocity) {
      if (push === null) return false;
      if (pop && engine.reducedMotion) {
        push.fadeOut();
      } else {
        push.progress.to(pop ? 0 : 1, {
          velocity,
          reduced: { duration: CROSS_FADE },
        });
      }
      if (pop) {
        clearTimeout(awaitingPop);
        awaitingPop = setTimeout(() => {
          stopAwaitingPop();
        }, 4000);
      }
      return true;
    },
  };
}
