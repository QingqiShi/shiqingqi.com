"use client";

import * as stylex from "@stylexjs/stylex";
import { useState, type ReactNode, type RefCallback } from "react";
import { EffectAttachment } from "../effect-layer/effect-attachment.tsx";
import type { StyleProp } from "../types.ts";
import { sidebarEdge, tabViewForm } from "./tab-view.stylex.ts";

/**
 * The `footer` at the bottom of the rail of a `TabView`. It is fixed to the
 * bottom of the viewport, and an empty box of the same height keeps its space
 * at the end of the rail.
 *
 * @internal
 */
export function RailFooter({
  css,
  children,
}: {
  css?: StyleProp;
  children: ReactNode;
}) {
  const [blockSize, setBlockSize] = useState(0);
  const measure: RefCallback<HTMLDivElement> = (element) => {
    if (element === null || typeof ResizeObserver === "undefined") {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      setBlockSize(element.offsetHeight);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  };
  return (
    <>
      <div aria-hidden css={[styles.room, dynamicStyles.room(blockSize)]} />
      <div ref={measure} data-tab-view-slot="footer" css={[css, styles.footer]}>
        <EffectAttachment value="viewport-bottom">{children}</EffectAttachment>
      </div>
    </>
  );
}

const styles = stylex.create({
  room: {
    display: { default: "block", "@media print": "none" },
    flexShrink: 0,
    marginBlockStart: "auto",
  },
  // The rail is `100dvh` tall. Safari on an iPad collapses its top bar while
  // the page scrolls, and updates `dvh` only when that animation ends, so the
  // bottom of the rail would jump then. The bottom of the viewport does not
  // move, so the footer is fixed to it, at the position it has at the end of
  // the rail. It has no inline inset, so it stays at the inline start of the
  // rail's content. A fixed box prints on every page, so in print the footer
  // is in the flow.
  footer: {
    position: { default: "fixed", "@media print": "static" },
    insetBlockEnd: sidebarEdge.paddingBlockEnd,
    inlineSize: `calc(${tabViewForm.inlineSize} - 2 * ${tabViewForm.paddingInline})`,
    marginBlockStart: "auto",
  },
});

const dynamicStyles = stylex.create({
  room: (blockSize: number) => ({ blockSize: `${String(blockSize)}px` }),
});
