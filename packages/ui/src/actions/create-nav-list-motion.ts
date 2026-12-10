import { DUST_ATTRACTOR_FALLOFF } from "../effect-layer/dust-element-value.ts";
import {
  boxIn,
  CAN_HOVER_QUERY,
  createFill,
  FADED,
  follow,
  glideTo,
  HOVER_SPRING,
  placeAt,
  setShown,
  showTo,
  springTo,
  type Box,
  type Fill,
} from "../motion/create-fill.ts";
import { FLOW_SPRING, type RestRate } from "../motion/create-flow-motion.ts";
import type { MotionEngine } from "../motion/create-motion-engine.ts";
import type { MotionValue } from "../motion/create-motion-value.ts";
import { px, writeStyles } from "../motion/px.ts";

/**
 * The attribute of each row that the hover fill can move to: a link, or the
 * button of a nested group.
 *
 * @internal
 */
export const NAV_ROW = "data-nav-row";

/**
 * The attribute of the icon of a row. When the current page changes, dust
 * leaves the icon of the old row and is pulled into the icon of the new row.
 *
 * @internal
 */
export const NAV_ICON = "data-nav-icon";

/**
 * The attribute of a fill while the pointer is pressed on it.
 *
 * @internal
 */
const NAV_PRESSED = "data-pressed";

/**
 * The attribute of the marker of the current page, so that a test can find it.
 *
 * @internal
 */
export const NAV_MARKER = "data-nav-marker";

const CURRENT = "[aria-current=page]";
/** How long the new icon keeps pulling dust in after the last burst, in s. */
const PULL_SECONDS = 1;
/** How far past the old icon a burst of dust flies before it turns back, in px. */
const FLIGHT = 40;
/**
 * The strength of the pull, as `useDustAttractor` takes it. It is at least
 * `PULL_STRENGTH`, and grows when the old icon is more than `PULL_FAR` px
 * away. A spring takes the same time for any distance, so a pull that grows
 * with the distance brings the dust in as the marker settles.
 */
const PULL_STRENGTH = 1.5;
const PULL_FAR = 150;

/**
 * The row that the marker sits on: the current link, or the row of the
 * outermost closed group that contains it.
 *
 * @internal
 */
export function markerTargetOf(current: Element): Element {
  let target = current;
  for (
    let rows = current.closest("ul[id]");
    rows !== null;
    rows = rows.parentElement?.closest("ul[id]") ?? null
  ) {
    const toggle = rows.parentElement?.previousElementSibling;
    if (toggle?.getAttribute("aria-expanded") === "false") target = toggle;
  }
  return target;
}

/** How far the farthest point of `from` is outside the box `to`. */
function farGap(from: Box, to: Box) {
  return Math.hypot(
    Math.max(0, to.x - from.x, from.x + from.width - to.x - to.width),
    Math.max(0, to.y - from.y, from.y + from.height - to.y - to.height),
  );
}

/**
 * Whether at least half of `box`, placed against `origin`, is visible: inside
 * every ancestor box that clips `from`, and inside the viewport. A scroller's
 * scroll padding keeps its content clear of the chrome that sticks over its
 * edges, so a row under that chrome counts as hidden.
 */
function isSeen(from: Element, origin: DOMRect, box: Box) {
  let top = origin.top + box.y;
  let bottom = top + box.height;
  for (
    let node = from.parentElement;
    node !== null;
    node = node.parentElement
  ) {
    const style = getComputedStyle(node);
    if (style.overflowY === "visible") continue;
    const clip = node.getBoundingClientRect();
    top = Math.max(
      top,
      clip.top + (Number.parseFloat(style.scrollPaddingTop) || 0),
    );
    bottom = Math.min(
      bottom,
      clip.bottom - (Number.parseFloat(style.scrollPaddingBottom) || 0),
    );
  }
  top = Math.max(top, 0);
  bottom = Math.min(bottom, window.innerHeight);
  return bottom - top >= box.height / 2;
}

/** The box of the icon of `row` inside `holder`, or `null` when the row has no icon or the icon has no width. */
function iconBoxOf(holder: HTMLElement, row: Element | null): Box | null {
  const icon = row?.querySelector(`[${NAV_ICON}]`);
  if (icon == null) return null;
  const box = boxIn(holder, icon);
  return box.width > 0 ? box : null;
}

function placeOn(element: HTMLElement, { x, y, width, height }: Box) {
  writeStyles(element, {
    translate: `${px(x)} ${px(y)}`,
    width: px(width),
    height: px(height),
  });
}

/** Gives `into` the value and velocity of `out`, then moves it to `target`. */
function carry(out: MotionValue, into: MotionValue, target: number) {
  into.set(out.get(), { velocity: out.getVelocity() });
  into.to(target);
}

/** Ends the press on the hover fill and on the marker. */
function release({ hover, marker }: { hover: Fill; marker: Fill }) {
  for (const fill of [hover, marker]) {
    fill.pressed.to(0);
    fill.element.removeAttribute(NAV_PRESSED);
  }
}

function boxOf(fill: Fill): Box {
  const [x, y, width, height] = fill.box.map((value) => value.get());
  return { x, y, width, height };
}

/**
 * The motion of a `NavList`. It has three parts: the marker of the current
 * page, the hover fill that glides under a fine pointer, and a wisp of dust
 * that moves from the icon of the old row to the icon of the new row when the
 * current page changes. The marker and the hover fill are one element each,
 * inside `box` and under the rows. They look the same, so the hover fill
 * hides on the marker's row. When the marker has no visible row to move from
 * and the pointer is on the new row, the marker starts at the hover fill.
 *
 * @internal
 */
export interface NavListMotion {
  /**
   * Starts the motion on the elements and puts the marker on its row at
   * once. `list` holds the rows, and `box` holds the list and the fills.
   * `shed` and `fan` are hidden elements that the motion places on the old
   * icon and on the new icon, for the effect layer to measure. `onPull` gets
   * how far and how strongly `fan` pulls dust in. It gets `shake` when `shed`
   * must also emit dust, and a reach of 0 when the pull ends. `canShed` says
   * whether the effect layer can draw the dust of `shed` now. When it cannot,
   * the marker moves without dust.
   */
  attach(parts: {
    box: HTMLElement;
    list: HTMLElement;
    marker: HTMLElement;
    hover: HTMLElement;
    shed: HTMLElement;
    fan: HTMLElement;
    onPull: (reach: number, strength: number, shake: boolean) => void;
    canShed: () => boolean;
  }): () => void;
  /** Moves the marker to the row of the current page once the render has committed. */
  refresh(): void;
  /**
   * Tells the motion that the group with the key `group` is moving the rows,
   * until `endMove`. The fills then follow their rows on the spring of the
   * rows. `readTarget` runs a read against the layout that the rows are moving
   * to, and `restRate` says how a row moves there.
   */
  moveWithRows(
    group: string,
    readTarget: ReadTarget,
    restRate: RestRateOf,
  ): void;
  endMove(group: string): void;
  /** The pointer came over `target`. */
  hoverOver(target: EventTarget, pointerType: string): void;
  /** The pointer left the list. */
  hoverOut(): void;
  /** A press started or ended on `target`. */
  press(target: EventTarget, isDown: boolean): void;
}

type ReadTarget = <T>(read: () => T) => T;

type RestRateOf = (row: Element) => RestRate;

/** @internal */
export function createNavListMotion(engine: MotionEngine): NavListMotion {
  let parts: {
    box: HTMLElement;
    marker: Fill;
    hover: Fill;
    shed: HTMLElement;
    fan: HTMLElement;
    canHover: MediaQueryList;
    onPull: (reach: number, strength: number, shake: boolean) => void;
    canShed: () => boolean;
  } | null = null;
  let markerRow: Element | null = null;
  let currentPage: Element | null = null;
  let hoverRow: Element | null = null;
  let isQueued = false;
  /** The groups that are moving the rows. While there is one, a layout change does not move a fill. */
  const movingGroups = new Map<
    string,
    { readTarget: ReadTarget; restRate: RestRateOf }
  >();
  /** The boxes of the old icons whose dust is still on its way, while the pull lasts. */
  let sources: Box[] = [];
  let cancelPullEnd: (() => void) | null = null;
  const rowOf = (target: EventTarget) =>
    target instanceof Element && parts !== null
      ? target.closest(`[${NAV_ROW}]`)
      : null;

  function endPull() {
    cancelPullEnd?.();
    cancelPullEnd = null;
    sources = [];
  }

  /**
   * Starts the marker from the box, visibility, size and press state that the
   * hover fill has, and springs it to `to`. The hover fill hides at once. Both
   * look the same, so the screen does not change.
   */
  function takeHover(to: Box) {
    if (parts === null) return;
    const { marker, hover } = parts;
    placeAt(marker, boxOf(hover));
    springTo(marker, to);
    carry(hover.shown, marker.shown, 1);
    carry(hover.size, marker.size, 1);
    carry(hover.pressed, marker.pressed, hover.pressed.target);
    marker.element.toggleAttribute(
      NAV_PRESSED,
      hover.element.hasAttribute(NAV_PRESSED),
    );
    hover.element.removeAttribute(NAV_PRESSED);
    setShown(hover, 0);
    hover.pressed.set(0);
  }

  /**
   * Emits a burst of dust from the icon of `fromRow` and pulls it into the icon
   * of `toRow`, together with the dust still on its way from other icons.
   */
  function passDust(fromRow: Element | null, toRow: Element, origin: DOMRect) {
    if (parts === null || engine.reducedMotion || !parts.canShed()) return;
    const { box, shed, fan, onPull } = parts;
    const to = iconBoxOf(box, toRow);
    if (to === null || !isSeen(box, origin, to)) return;
    const from = iconBoxOf(box, fromRow);
    const sheds = from !== null && isSeen(box, origin, from);
    if (sheds) {
      placeOn(shed, from);
      sources.push(from);
    }
    if (sources.length === 0) return;
    placeOn(fan, to);
    const gap = Math.max(...sources.map((source) => farGap(source, to)));
    onPull(
      (gap + FLIGHT) / DUST_ATTRACTOR_FALLOFF,
      PULL_STRENGTH * Math.max(1, gap / PULL_FAR),
      sheds,
    );
    cancelPullEnd?.();
    cancelPullEnd = engine.loop.at(engine.loop.now() + PULL_SECONDS, () => {
      endPull();
      parts?.onPull(0, PULL_STRENGTH, false);
    });
  }

  function readAtRest<T>(read: () => T) {
    let composed = read;
    for (const { readTarget } of movingGroups.values()) {
      const inner = composed;
      composed = () => readTarget(inner);
    }
    return composed();
  }

  function update(isFirst: boolean) {
    if (parts === null) return;
    if (movingGroups.size === 0) place(isFirst);
    else if (parts.box.querySelector(CURRENT) !== currentPage) {
      readAtRest(() => {
        place(false);
      });
    }
  }

  function place(isFirst: boolean) {
    if (parts === null) return;
    const { box, marker, hover } = parts;
    const origin = box.getBoundingClientRect();
    if (hoverRow !== null && hoverRow.isConnected) {
      follow(hover, boxIn(box, hoverRow));
    }
    const current = box.querySelector(CURRENT);
    const was = markerRow;
    const wasPage = currentPage;
    currentPage = current;
    if (current === null) {
      markerRow = null;
      showTo(marker, false);
      return;
    }
    const target = markerTargetOf(current);
    markerRow = target;
    const to = boxIn(box, target);
    if (isFirst) {
      placeAt(marker, to);
      setShown(marker, 1);
      return;
    }
    if (target === was) {
      follow(marker, to);
      return;
    }
    const isSolid = marker.shown.target === 1 && marker.shown.get() > FADED;
    const isHovered = hoverRow === target && hover.shown.get() > FADED;
    const isOldSeen = isSolid && isSeen(box, origin, boxOf(marker));
    if (current !== wasPage) passDust(was, target, origin);
    if (isOldSeen) {
      springTo(marker, to);
      showTo(marker, true);
      // The hover fill fades out on the marker's spring while the marker
      // moves over it, so the row is never empty.
      if (isHovered) hover.shown.to(0, { spring: marker.spring });
      return;
    }
    if (isHovered) {
      takeHover(to);
      return;
    }
    placeAt(marker, to);
    setShown(marker, 0);
    showTo(marker, true);
  }

  return {
    attach({
      box,
      list,
      marker: markerElement,
      hover: hoverElement,
      shed,
      fan,
      onPull,
      canShed,
    }) {
      const marker = createFill(engine, markerElement, FLOW_SPRING);
      const hover = createFill(engine, hoverElement, HOVER_SPRING);
      parts = {
        box,
        marker,
        hover,
        shed,
        fan,
        canHover: window.matchMedia(CAN_HOVER_QUERY),
        onPull,
        canShed,
      };
      update(true);
      // The rows move when a group opens or closes, when the fonts load, and
      // when the list changes width. Each of these resizes the list. The
      // observer runs after layout and before paint, so the fills stay on
      // their rows in the same frame.
      const observer =
        typeof ResizeObserver === "undefined"
          ? null
          : new ResizeObserver(() => {
              update(false);
            });
      observer?.observe(list);
      return () => {
        observer?.disconnect();
        endPull();
        marker.binding.unbind();
        hover.binding.unbind();
        parts = null;
        markerRow = null;
        currentPage = null;
        hoverRow = null;
      };
    },
    refresh() {
      if (isQueued) return;
      isQueued = true;
      queueMicrotask(() => {
        isQueued = false;
        update(false);
      });
    },
    moveWithRows(group, readTarget, restRate) {
      movingGroups.set(group, { readTarget, restRate });
      if (parts === null) return;
      const { box, marker, hover } = parts;
      const current = box.querySelector(CURRENT);
      const isNewPage = current !== currentPage;
      if (isNewPage) update(false);
      const row =
        current === null || isNewPage ? null : markerTargetOf(current);
      const shownHoverRow = hoverRow?.isConnected === true ? hoverRow : null;
      const [markerTo, hoverTo] = readAtRest(() => [
        row === null ? null : boxIn(box, row),
        shownHoverRow === null ? null : boxIn(box, shownHoverRow),
      ]);
      if (row !== null && markerTo !== null) {
        markerRow = row;
        if (marker.shown.target === 1) {
          springTo(marker, markerTo, FLOW_SPRING, restRate(row).trail);
        } else {
          placeAt(marker, markerTo);
          showTo(marker, true);
        }
      }
      if (shownHoverRow !== null && hoverTo !== null) {
        springTo(hover, hoverTo, FLOW_SPRING, restRate(shownHoverRow).trail);
      }
    },
    endMove(group) {
      movingGroups.delete(group);
      update(false);
    },
    hoverOver(target, pointerType) {
      if (parts === null) return;
      const { box, hover, canHover } = parts;
      if (pointerType !== "mouse" || !canHover.matches) return;
      const row = rowOf(target);
      if (row === hoverRow) return;
      const wasOnMarker = hoverRow !== null && hoverRow === markerRow;
      hoverRow = row;
      if (row === null || row === markerRow) {
        showTo(hover, false);
        return;
      }
      if (movingGroups.size === 0) {
        // When the pointer comes from the marker's row, the fill grows in at
        // the new row. A fill that glided out of the marker would look as if
        // the marker came off.
        glideTo(hover, boxIn(box, row), wasOnMarker);
        return;
      }
      const at = boxIn(box, row);
      const to = readAtRest(() => boxIn(box, row));
      const rest = [...movingGroups.values()]
        .map(({ restRate }) => restRate(row))
        .reduce((most, next) => (next.rate > most.rate ? next : most));
      if (wasOnMarker || hover.shown.get() <= FADED) {
        placeAt(hover, at);
        setShown(hover, 0);
        // The fill starts at the row's current position with the row's
        // velocity, so that one spring keeps it on the row.
        const [x, y] = hover.box;
        x.set(at.x, { velocity: (to.x - at.x) * rest.rate });
        y.set(at.y, { velocity: (to.y - at.y) * rest.rate });
      }
      springTo(hover, to, FLOW_SPRING, rest.trail);
      showTo(hover, true);
    },
    hoverOut() {
      if (parts === null) return;
      hoverRow = null;
      showTo(parts.hover, false);
      release(parts);
    },
    press(target, isDown) {
      if (parts === null) return;
      if (!isDown) {
        release(parts);
        return;
      }
      if (rowOf(target) !== hoverRow) return;
      const fill = hoverRow === markerRow ? parts.marker : parts.hover;
      fill.pressed.to(1);
      fill.element.setAttribute(NAV_PRESSED, "");
    },
  };
}
