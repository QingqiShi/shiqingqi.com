/**
 * The Effect attachment that an element declares: what its effects move with.
 * `page` is the default: the content of the page, which the scroll `<canvas>`
 * elements cover. `viewport` is the viewport, from its top or its bottom
 * edge. `region` is the content of a Scroll region on the attachment `parent`.
 * `sticky` is a sticky box: while it is stuck, the elements in it move with
 * the attachment around the scroller that it sticks to, and else with its
 * parent attachment.
 *
 * @internal
 */
export type EffectAttachmentRef =
  | { readonly kind: "page" }
  | { readonly kind: "viewport"; readonly edge: "top" | "bottom" }
  | {
      readonly kind: "region";
      readonly id: number;
      readonly parent: EffectAttachmentRef;
    }
  | {
      readonly kind: "sticky";
      readonly id: number;
      readonly parent: EffectAttachmentRef;
    };

/**
 * The attachment that the elements of a declared attachment draw on now. It
 * names the `<canvas>` elements to draw on: `"page"` for the two scroll
 * canvases of the page, `"fixed"` for the viewport, `"fixedBottom"` for the
 * viewport's bottom edge, or the id of a Scroll region for the two scroll
 * canvases of that region.
 *
 * @internal
 */
export type AttachmentKey = "page" | "fixed" | "fixedBottom" | number;

/**
 * Whether `key` names the viewport, from its top edge or its bottom edge.
 *
 * @internal
 */
export const isViewportAttachment = (
  key: AttachmentKey,
): key is "fixed" | "fixedBottom" => key === "fixed" || key === "fixedBottom";

/**
 * The attachments that every frame has. A frame lists them in this order,
 * before its Scroll regions.
 *
 * @internal
 */
export const FIXED_ATTACHMENT_KEYS: readonly AttachmentKey[] = [
  "page",
  "fixed",
  "fixedBottom",
];

/**
 * What `resolveAttachment` needs to know now: whether the sticky box `id` is
 * stuck, and whether the Scroll region `id` has both its scroller and its
 * content box. Until a region has both, its elements draw on its parent
 * attachment.
 *
 * @internal
 */
export interface AttachmentState {
  readonly isStuck: (id: number) => boolean;
  readonly hasRegion: (id: number) => boolean;
}

/** @internal */
export const PAGE_ATTACHMENT: EffectAttachmentRef = { kind: "page" };
/** @internal */
export const VIEWPORT_ATTACHMENT: EffectAttachmentRef = {
  kind: "viewport",
  edge: "top",
};
/** @internal */
export const VIEWPORT_BOTTOM_ATTACHMENT: EffectAttachmentRef = {
  kind: "viewport",
  edge: "bottom",
};

/**
 * The Scroll region whose scroll moves an attachment: `"page"`, the id of a
 * region, or `null` for the viewport. A sticky box on the attachment sticks to
 * the scroller of this region.
 *
 * @internal
 */
export function scrollRegionOf(
  ref: EffectAttachmentRef,
  hasRegion: (id: number) => boolean,
): "page" | number | null {
  switch (ref.kind) {
    case "page":
      return "page";
    case "viewport":
      return null;
    case "region":
      return hasRegion(ref.id) ? ref.id : scrollRegionOf(ref.parent, hasRegion);
    case "sticky":
      return scrollRegionOf(ref.parent, hasRegion);
  }
}

/**
 * The attachment that the elements on an attachment draw on now. A stuck
 * sticky box does not move with the scroll that it sticks to, so its
 * elements draw on the attachment around that scroller: the viewport for
 * the page, or the parent of a Scroll region.
 *
 * @internal
 */
export function resolveAttachment(
  ref: EffectAttachmentRef,
  state: AttachmentState,
): AttachmentKey {
  switch (ref.kind) {
    case "page":
      return "page";
    case "viewport":
      return ref.edge === "bottom" ? "fixedBottom" : "fixed";
    case "region":
      return state.hasRegion(ref.id)
        ? ref.id
        : resolveAttachment(ref.parent, state);
    case "sticky":
      return isStuckOnScroll(ref, state)
        ? resolveAroundScroll(ref.parent, state)
        : resolveAttachment(ref.parent, state);
  }
}

function isStuckOnScroll(
  ref: EffectAttachmentRef & { kind: "sticky" },
  state: AttachmentState,
) {
  return (
    scrollRegionOf(ref.parent, state.hasRegion) !== null &&
    state.isStuck(ref.id)
  );
}

/** The attachment around the scroller that moves the attachment `ref`. */
function resolveAroundScroll(
  ref: EffectAttachmentRef,
  state: AttachmentState,
): AttachmentKey {
  switch (ref.kind) {
    case "page":
      return "fixed";
    case "viewport":
      return resolveAttachment(ref, state);
    case "region":
      return state.hasRegion(ref.id)
        ? resolveAttachment(ref.parent, state)
        : resolveAroundScroll(ref.parent, state);
    case "sticky":
      return resolveAroundScroll(ref.parent, state);
  }
}

/**
 * Every attachment that the elements on an attachment can draw on, over
 * every combination of stuck and not stuck sticky boxes in its chain.
 *
 * @internal
 */
export function reachableAttachments(
  ref: EffectAttachmentRef,
  hasRegion: (id: number) => boolean,
): AttachmentKey[] {
  const keys = new Set<AttachmentKey>();
  const visit = (stuck: ReadonlySet<number>) => {
    keys.add(
      resolveAttachment(ref, { isStuck: (id) => stuck.has(id), hasRegion }),
    );
  };
  const stickies = stickiesOf(ref);
  // A chain has few sticky boxes, so trying every combination is cheap.
  for (let mask = 0; mask < 1 << stickies.length; mask++) {
    visit(new Set(stickies.filter((_, index) => (mask & (1 << index)) !== 0)));
  }
  return [...keys];
}

/**
 * The edge of the viewport in the chain of an attachment, or `null` when the
 * chain has no viewport.
 *
 * @internal
 */
export function viewportEdgeOf(
  ref: EffectAttachmentRef,
): "top" | "bottom" | null {
  switch (ref.kind) {
    case "page":
      return null;
    case "viewport":
      return ref.edge;
    case "region":
    case "sticky":
      return viewportEdgeOf(ref.parent);
  }
}

/**
 * Each sticky attachment in the chain of an attachment, the nearest first.
 *
 * @internal
 */
export function stickyRefsOf(
  ref: EffectAttachmentRef,
): (EffectAttachmentRef & { readonly kind: "sticky" })[] {
  switch (ref.kind) {
    case "page":
    case "viewport":
      return [];
    case "region":
      return stickyRefsOf(ref.parent);
    case "sticky":
      return [ref, ...stickyRefsOf(ref.parent)];
  }
}

/**
 * The id of each sticky box in the chain of an attachment, the nearest first.
 *
 * @internal
 */
export function stickiesOf(ref: EffectAttachmentRef): number[] {
  return stickyRefsOf(ref).map(({ id }) => id);
}

/**
 * The id of each Scroll region in the chain of an attachment, the nearest first.
 *
 * @internal
 */
export function regionsOf(ref: EffectAttachmentRef): number[] {
  switch (ref.kind) {
    case "page":
    case "viewport":
      return [];
    case "region":
      return [ref.id, ...regionsOf(ref.parent)];
    case "sticky":
      return regionsOf(ref.parent);
  }
}
