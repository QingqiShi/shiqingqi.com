import { use, useState, type RefCallback } from "react";
import { scrollsBlock } from "./check-declared-attachment.ts";
import type { EffectRegistry } from "./create-effect-registry.ts";
import {
  allocateRegion,
  EffectAttachmentContext,
  EffectContainedContext,
  setRegionScroller,
} from "./effect-attachment-context.ts";
import { EffectLayerContext } from "./effect-layer-context.ts";
import type { EffectAttachmentRef } from "./resolve-attachment.ts";

/**
 * A Scroll region as `useScrollRegion` returns it: the ref for the
 * scroller, the ref for its content box, and the Effect attachment it
 * declares, for `EffectAttachment`.
 */
export interface ScrollRegionRef {
  /** Attach to the scroller: the box with `overflow: auto` or `scroll`. */
  readonly scroller: RefCallback<Element>;
  /**
   * Attach to the content box: one in-flow box with `position: relative`
   * in the scroller, which holds all of the scrolled content.
   */
  readonly content: RefCallback<Element>;
  /** @internal */
  readonly attachment: EffectAttachmentRef;
}

/**
 * Makes a scroller a Scroll region, so that the effects of the elements in
 * it move with its scroll: attach `scroller` to the scroller and `content`
 * to its content box, and wrap the content in
 * `<EffectAttachment value={region}>`.
 *
 * ```tsx
 * const region = useScrollRegion();
 * const { scroller, content } = region;
 * <div ref={scroller} css={styles.scroller}>
 *   <div ref={content} css={styles.content}>
 *     <EffectAttachment value={region}>{children}</EffectAttachment>
 *   </div>
 * </div>
 * ```
 *
 * The content box must have `position: relative`, must hold all of the
 * scrolled content, and must not be the scroller. The effect layer puts the
 * region's `<canvas>` elements at the end of the content box, under
 * `layer.effect`, so they cover that box and scroll with it. A scroll then
 * measures nothing. The region takes part in the stacking context around
 * it: chrome in the scroller that must stay over the effects needs
 * `layer.raised`. The scroll is vertical; a region that scrolls only
 * horizontally keeps its elements on the parent attachment. The effect hooks
 * of the scroller itself are on the parent attachment. When the scroller does
 * not scroll on the block axis, for example because its `overflow` is
 * `visible` at one width and the page scrolls its content instead, the region
 * does not exist: its elements and its sticky boxes are on the parent
 * attachment. A sticky box in the region sticks to the scroller, so
 * `useEffectSticky` watches it against the scroller. Inside
 * `<EffectAttachment value="containing-block">`, the refs do nothing. Outside
 * an `EffectLayerProvider`, they only give the scroller to that watch.
 */
export function useScrollRegion(): ScrollRegionRef {
  const registry = use(EffectLayerContext);
  const parent = use(EffectAttachmentContext);
  const isContained = use(EffectContainedContext);
  const [attachment, setAttachment] = useState(
    (): EffectAttachmentRef & { kind: "region" } => ({
      kind: "region",
      id: allocateRegion(),
      parent,
    }),
  );
  // The descendants compare attachments by identity, so keep this one until the
  // parent changes.
  if (attachment.parent !== parent) {
    setAttachment({ ...attachment, parent });
  }
  return regionRefs(isContained ? null : registry, attachment);
}

function regionRefs(
  registry: EffectRegistry | null,
  attachment: EffectAttachmentRef & { kind: "region" },
): ScrollRegionRef {
  const register = (part: "scroller" | "content", element: Element) =>
    registry?.registerRegion(attachment.id, attachment.parent, part, element);
  const contentRef = (element: Element | null) =>
    element === null ? undefined : register("content", element);
  const scrollerRef = (element: Element | null) => {
    if (element === null) {
      return undefined;
    }
    let unregister: (() => void) | null = null;
    const leave = () => {
      if (unregister === null) return;
      setRegionScroller(attachment.id, null);
      unregister();
      unregister = null;
    };
    const follow = () => {
      if (!scrollsBlock(element)) {
        leave();
      } else if (unregister === null) {
        setRegionScroller(attachment.id, element);
        unregister = register("scroller", element) ?? (() => {});
      }
    };
    follow();
    // A container query can change the overflow of the scroller, and that
    // change also changes its size.
    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(follow);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      leave();
    };
  };
  return { scroller: scrollerRef, content: contentRef, attachment };
}
