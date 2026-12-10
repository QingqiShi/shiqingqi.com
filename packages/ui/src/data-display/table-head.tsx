"use client";

import * as stylex from "@stylexjs/stylex";
import type { ComponentProps } from "react";
import { EffectAttachment } from "../effect-layer/effect-attachment.tsx";
import { useEffectSticky } from "../effect-layer/use-effect-sticky.ts";
import { mergeRefs } from "../merge-refs.ts";
import { layer } from "../tokens.stylex.ts";
import type { StyleProp } from "../types.ts";
import { tableTokens } from "./table.stylex.ts";

interface TableHeadProps extends Omit<
  ComponentProps<"thead">,
  "className" | "style"
> {
  /**
   * StyleX styles merged over the head group's own — the config-layer escape
   * hatch.
   *
   * @zh 合并在表头分组自身样式之上的 StyleX 样式——配置层的逃生舱口。
   */
  css?: StyleProp;
}

/** The `<thead>` group. Sticks when the root sets `stickyHeader`. */
export function TableHead({
  css,
  ref,
  children,
  ...restProps
}: TableHeadProps) {
  const sticky = useEffectSticky();
  const { ref: stickyRef, css: stickyCss } = sticky;
  return (
    <thead
      {...restProps}
      ref={mergeRefs(ref, stickyRef)}
      css={[styles.head, css, stickyCss]}
    >
      <EffectAttachment value={sticky}>{children}</EffectAttachment>
    </thead>
  );
}

const styles = stylex.create({
  head: {
    position: "sticky",
    insetBlockStart: tableTokens.headInset,
    // The head sits above the rows. The table's scroller isolates this layer,
    // so it stays inside the scroller.
    zIndex: layer.raised,
    backgroundColor: tableTokens.headBackground,
  },
});
