/**
 * The attribute an element has while an effect draws in its place.
 *
 * @internal
 */
export const EFFECT_DRAWN_ATTRIBUTE = "data-effect-drawn";

/**
 * Sets `data-effect-drawn` on an element while an effect draws in its place,
 * so that the element's own styles can hide what the element draws itself.
 * Those styles keep every box and colour that an effect reads, so the element
 * tracker does not measure again because of the attribute.
 *
 * @internal
 */
export function markEffectDrawn(element: Element, drawn: boolean) {
  element.toggleAttribute(EFFECT_DRAWN_ATTRIBUTE, drawn);
}
