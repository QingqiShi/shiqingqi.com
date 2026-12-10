import { EFFECT_DRAWN_ATTRIBUTE } from "./mark-effect-drawn.ts";

/**
 * The attribute of a registered element whose content an effect can draw
 * from a snapshot, such as the track of a SegmentedControl. The snapshot
 * holds the element's children, each in its place in the border box, as
 * `contentAt` reads it. It leaves out the element's own fill, border, shadow
 * and outline, which are the surface under the content.
 *
 * @internal
 */
export const EFFECT_CONTENT = "data-effect-content";

/**
 * The attribute of an element inside an `EFFECT_CONTENT` element that the
 * effect draws itself, so the snapshot leaves it out. With no value, the
 * snapshot leaves out the element and all of its content, such as an
 * indicator. With `"surface"`, it leaves out only the element's own fill,
 * border, shadow and outline, such as a segment's.
 *
 * @internal
 */
export const EFFECT_OMIT = "data-effect-omit";

/**
 * The elements that `EFFECT_OMIT` leaves out with all of their content.
 *
 * @internal
 */
export const OMITTED = `[${EFFECT_OMIT}]:not([${EFFECT_OMIT}="surface"])`;

/**
 * The attribute of an `EFFECT_CONTENT` element, or of a part of its content
 * such as a segment, while an effect draws that content from the snapshot
 * instead of the page. The element's styles then hide the content with
 * `filter: opacity(0)` and keep its own surface. The snapshot does not copy
 * `filter`, so it still shows the content unhidden.
 *
 * @internal
 */
export const EFFECT_CONTENT_DRAWN = "data-effect-content-drawn";

/**
 * The attributes that the effect layer writes to mark that an effect draws
 * in place of an element or of its content. They change nothing that the
 * layer measures or copies into a snapshot.
 *
 * @internal
 */
export const EFFECT_MARKS: ReadonlySet<string> = new Set([
  EFFECT_DRAWN_ATTRIBUTE,
  EFFECT_CONTENT_DRAWN,
]);

/**
 * How an effect draws over the content of an `EFFECT_CONTENT` element. With
 * `"cover"`, the effect also draws the surface under the content, so it can
 * cover the content of the page where it needs to. With `"own"`, the effect
 * cannot draw that surface, as with Glass, so it draws the content, or the
 * parts of it that it names, and those parts hide their own.
 *
 * @internal
 */
export type ContentMode = "cover" | "own";
