import type {
  EffectElement,
  EffectPage,
  EffectRange,
  EffectScope,
} from "./page-layout.ts";
import { isViewportAttachment } from "./resolve-attachment.ts";
import type {
  EffectElementRecord,
  EffectInput,
  EffectPointer,
  EffectScope as EffectScopeRecord,
  ElementRange,
} from "./types.ts";

/**
 * The bit of `EffectElement.flags` for an element attached to the viewport,
 * at its top or at its bottom edge.
 *
 * @internal
 */
export const ELEMENT_FIXED = 1;

/**
 * The index value that means none in a buffer of `pageLayout`, such as
 * `EffectScope.container` for the page, which has no Effect container.
 *
 * @internal
 */
export const NO_INDEX = 0xff_ff_ff_ff;

/**
 * The bits of `EffectPage.pointerFlags`.
 *
 * @internal
 */
export const POINTER_PRESENT = 1;
/** @internal */
export const POINTER_PRESSED = 2;

const NO_CONTENT = [0, 0, 0, 0] as const;

/**
 * `effectElements[index]` for an element of `EffectFrame.elements`, with
 * `content`, the rectangle of the element's content snapshot in the content
 * texture, or zeros when it has none.
 *
 * @internal
 */
export function effectElementValue(
  element: EffectElementRecord,
  content: readonly [number, number, number, number] = NO_CONTENT,
): EffectInput<typeof EffectElement> {
  return {
    rect: [element.x, element.y, element.width, element.height],
    radii: element.radii,
    fill: element.fill,
    roles: element.roles,
    flags: isViewportAttachment(element.attachment) ? ELEMENT_FIXED : 0,
    cornerExponent: element.cornerExponent,
    id: element.id,
    scope: element.scopeIndex,
    grayscale: element.grayscale,
    content,
  };
}

/**
 * `effectScopes[index]` for a scope of `EffectFrame.scopes`.
 *
 * @internal
 */
export function effectScopeValue(
  scope: EffectScopeRecord,
): EffectInput<typeof EffectScope> {
  return {
    id: scope.id,
    container: scope.container === -1 ? NO_INDEX : scope.container,
  };
}

/**
 * The entries of `effectRanges`: the ranges of each scope, scope after scope.
 *
 * @internal
 */
export function effectRangeValues(
  scopes: readonly EffectScopeRecord[],
): EffectInput<typeof EffectRange>[] {
  return scopes.flatMap(({ ranges }) =>
    ranges.map(
      ({ firstElement, elementCount }: ElementRange) =>
        [firstElement, elementCount] as const,
    ),
  );
}

/**
 * `effectPage` for this frame.
 *
 * @internal
 */
export function effectPageValue(values: {
  viewport: readonly [number, number, number, number];
  pointer: EffectPointer;
  documentSize: readonly [number, number];
  seconds: number;
  delta: number;
  elementCount: number;
  scopeCount: number;
  attachmentCount: number;
}): EffectInput<typeof EffectPage> {
  const { pointer } = values;
  return {
    viewport: values.viewport,
    pointerPosition: [pointer.x, pointer.y],
    pointerVelocity: [pointer.velocityX, pointer.velocityY],
    documentSize: values.documentSize,
    seconds: values.seconds,
    delta: values.delta,
    elementCount: values.elementCount,
    pointerFlags:
      (pointer.present ? POINTER_PRESENT : 0) |
      (pointer.pressed ? POINTER_PRESSED : 0),
    scopeCount: values.scopeCount,
    attachmentCount: values.attachmentCount,
  };
}
