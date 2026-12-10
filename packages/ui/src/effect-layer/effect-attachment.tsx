"use client";

import { use, type ReactNode } from "react";
import {
  EffectAttachmentContext,
  EffectContainedContext,
} from "./effect-attachment-context.ts";
import {
  VIEWPORT_BOTTOM_ATTACHMENT,
  VIEWPORT_ATTACHMENT,
  type EffectAttachmentRef,
} from "./resolve-attachment.ts";
import type { EffectSticky } from "./use-effect-sticky.ts";
import type { ScrollRegionRef } from "./use-scroll-region.ts";

interface EffectAttachmentProps {
  /**
   * What the content moves with. `"viewport"` for content that is fixed to
   * the viewport, `"viewport-bottom"` for content that is fixed to the
   * viewport's bottom edge, the result of `useEffectSticky` for content in
   * a sticky box, or the region from `useScrollRegion` for the content of a
   * Scroll region. `"containing-block"` for a box that holds the fixed and sticky
   * boxes inside it, such as a preview stage with a `transform`: the content
   * then moves with the attachment around the box, whatever it declares inside.
   *
   * @zh 内容随什么移动。固定在视口上的内容用 `"viewport"`，固定在视口底边的内容用 `"viewport-bottom"`，粘性盒子里的内容用 `useEffectSticky` 的返回值，滚动区域的内容用 `useScrollRegion` 返回的区域。`"containing-block"` 用于自己容纳内部固定与粘性盒子的盒子，例如带 `transform` 的预览舞台：此时内容随盒子外的附着对象移动，无论内部声明了什么。
   */
  value:
    | "viewport"
    | "viewport-bottom"
    | "containing-block"
    | EffectSticky
    | ScrollRegionRef;
  /**
   * The content. Each effect hook in it, at any depth, draws its effects on
   * this Effect attachment, also when its element is portalled out, until an
   * `EffectAttachment` inside declares another.
   *
   * @zh 内容。其中任意层级的效果 Hook 都在这个效果附着对象上绘制效果，即使它的元素被传送到外面；直到内部的另一个 `EffectAttachment` 声明别的附着对象为止。
   */
  children: ReactNode;
}

/**
 * Declares the Effect attachment of the effect hooks inside it: what their
 * effects move with. The effect layer draws them on the `<canvas>` element
 * of that attachment, so a scroll moves the effects with the content and the
 * layer does not measure them again. Content with no `EffectAttachment` above
 * it moves with the page. Wrap content that is fixed to the viewport:
 *
 * ```tsx
 * <nav css={styles.fixedBar}>
 *   <EffectAttachment value="viewport">{children}</EffectAttachment>
 * </nav>
 * ```
 *
 * A component never adds a `<canvas>` element of its own for its effects.
 * In development, the layer warns in the console when a declaration does
 * not agree with where the browser lays an element out.
 */
export function EffectAttachment({ value, children }: EffectAttachmentProps) {
  const isContained = use(EffectContainedContext);
  if (value === "containing-block") {
    return <EffectContainedContext value>{children}</EffectContainedContext>;
  }
  if (isContained) {
    return children;
  }
  const declared: EffectAttachmentRef =
    value === "viewport"
      ? VIEWPORT_ATTACHMENT
      : value === "viewport-bottom"
        ? VIEWPORT_BOTTOM_ATTACHMENT
        : value.attachment;
  return (
    <EffectAttachmentContext value={declared}>
      {children}
    </EffectAttachmentContext>
  );
}

/**
 * `EffectAttachment` when `value` is set, or else the children alone, for a
 * component whose box is an attachment only in some modes.
 *
 * @internal
 */
export function OptionalEffectAttachment({
  value,
  children,
}: {
  value: EffectAttachmentProps["value"] | null;
  children: ReactNode;
}) {
  return value === null ? (
    children
  ) : (
    <EffectAttachment value={value}>{children}</EffectAttachment>
  );
}
