import { createContext } from "react";
import {
  PAGE_ATTACHMENT,
  regionsOf,
  type EffectAttachmentRef,
} from "./resolve-attachment.ts";

/**
 * The Effect attachment that the effect hooks under it register on: the one
 * that the nearest `EffectAttachment` above them declares, or the page.
 *
 * @internal
 */
export const EffectAttachmentContext =
  createContext<EffectAttachmentRef>(PAGE_ATTACHMENT);

/**
 * Whether a box above holds the fixed and sticky boxes inside it, as
 * `<EffectAttachment value="containing-block">` declares. Under such a box, each
 * `EffectAttachment` keeps the attachment around that box.
 *
 * @internal
 */
export const EffectContainedContext = createContext(false);

let lastSticky = 0;

/**
 * An id that no sticky attachment on this page has yet.
 *
 * @internal
 */
export function allocateSticky() {
  lastSticky += 1;
  return lastSticky;
}

let lastRegion = 0;

/**
 * An id that no Scroll region on this page has yet.
 *
 * @internal
 */
export function allocateRegion() {
  lastRegion += 1;
  return lastRegion;
}

const regionScrollers = new Map<number, Element>();
const scrollerListeners = new Set<() => void>();
let isNotifying = false;

/**
 * Sets the scroller of the Scroll region `id`, or clears it for `null`, so
 * that a sticky box in the region sticks to it. It notifies the listeners
 * once, after the current task, when React has attached and detached all
 * refs of the commit.
 *
 * @internal
 */
export function setRegionScroller(id: number, scroller: Element | null) {
  if (scroller === null) {
    regionScrollers.delete(id);
  } else {
    regionScrollers.set(id, scroller);
  }
  if (!isNotifying) {
    isNotifying = true;
    queueMicrotask(() => {
      isNotifying = false;
      for (const listener of scrollerListeners) {
        listener();
      }
    });
  }
}

/**
 * The scroller that a sticky box on the attachment `ref` sticks to: the
 * scroller of the nearest Scroll region in its chain that has one, or
 * `null` for the viewport.
 *
 * @internal
 */
export function scrollerOf(ref: EffectAttachmentRef): Element | null {
  for (const id of regionsOf(ref)) {
    const scroller = regionScrollers.get(id);
    if (scroller !== undefined) {
      return scroller;
    }
  }
  return null;
}

/**
 * Calls `listener` after the scroller of a Scroll region changes, and
 * returns a function that removes the listener.
 *
 * @internal
 */
export function onRegionScrollers(listener: () => void) {
  scrollerListeners.add(listener);
  return () => {
    scrollerListeners.delete(listener);
  };
}
