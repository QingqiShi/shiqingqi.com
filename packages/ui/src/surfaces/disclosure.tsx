"use client";

import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import * as stylex from "@stylexjs/stylex";
import { useRef, type ComponentProps, type ReactNode } from "react";
import { breakpoints } from "../breakpoints.stylex.ts";
import { color } from "../color.stylex.ts";
import { useDisclosure } from "../hooks/use-disclosure.ts";
import { mergeRefs } from "../merge-refs.ts";
import { useBinding } from "../motion/use-binding.ts";
import { useFlowBlock } from "../motion/use-flow-block.tsx";
import { useFlowPanel } from "../motion/use-flow-panel.ts";
import { a11y } from "../primitives/a11y.stylex.ts";
import { corner } from "../primitives/corner.stylex.ts";
import { buttonReset } from "../primitives/reset.stylex.ts";
import { typeRole } from "../primitives/type.stylex.ts";
import { border, controlSize, font, space } from "../tokens.stylex.ts";
import type { StyleProp } from "../types.ts";
import { cardSurface } from "./card.stylex.ts";

interface DisclosureBaseProps extends Omit<
  ComponentProps<"div">,
  "children" | "className" | "style"
> {
  /**
   * Header content — the whole row is the trigger, so keep this text and
   * decoration only. Drop to the `useDisclosure` hook for a header that holds
   * its own link, which would nest a control inside a button.
   *
   * @zh 标题内容——整行都是触发器，因此这里应只放文本与装饰。若标题需要承载自己的链接，请改用 `useDisclosure` Hook，否则会把控件嵌套进按钮里。
   */
  summary: ReactNode;
  /**
   * Panel content, revealed when open.
   *
   * @zh 展开时显示的面板内容。
   */
  children: ReactNode;
  /**
   * Decorative leading icon in the header, rendered `aria-hidden`.
   *
   * @zh 标题行的装饰性前置图标，以 `aria-hidden` 渲染。
   */
  icon?: ReactNode;
  /**
   * Content between the summary and the caret — a count, a status badge. It
   * stays in the accessibility tree, so it reads as part of the trigger's name
   * and must not be interactive.
   *
   * @zh 位于摘要与箭头之间的内容——计数或状态标记。它保留在无障碍树中，因此会作为触发器名称的一部分被朗读，且不得为可交互元素。
   */
  trailing?: ReactNode;
  /**
   * The open/closed indicator. Defaults to a caret that rotates on open; pass a
   * node to swap it, or `null` to drop it.
   *
   * @zh 展开／折叠指示符。默认渲染为展开时会旋转的箭头；传入节点可替换它，传入 `null` 可移除。
   */
  indicator?: ReactNode;
  /**
   * `"plain"` (the default) is chrome-free, for a disclosure that sits inside a
   * surface that something else already owns. `"card"` wraps both parts in the shared
   * bordered card surface and rules the panel off from the header. Both make
   * the header the whole row, with the caret at its far end. `"inline"` is
   * plain with a trigger only as wide as its label and the caret right after
   * it, for a small expander inside a row whose far end belongs to something
   * else; its panel still takes the full width.
   *
   * @zh `"plain"`（默认）不带外框，适用于内部已有其他表面承载的折叠面板；`"card"` 将两部分一并包进共享的描边卡片表面，并用分隔线把面板与标题分开。这两种外观都让标题占满整行，箭头位于行尾。`"inline"` 与 plain 一样不带外框，但触发器只与标签同宽，箭头紧跟标签之后，适用于行内的小型展开控件，而该行的末端另有他用；面板仍占满整个宽度。
   */
  look?: "plain" | "card" | "inline";
  /**
   * Steps the panel in to line up with the summary, past the `icon`, for a
   * tree such as folders in folders, where each level steps in. On a narrow
   * screen it steps in by the icon alone, so that a deep tree keeps its width.
   * It changes nothing without an `icon`.
   *
   * @zh 让面板内缩，越过 `icon` 与摘要对齐，适用于文件夹套文件夹这类逐级内缩的树。在窄屏上只内缩一个图标的宽度，使深层的树仍有足够宽度。没有 `icon` 时不起作用。
   */
  indent?: boolean;
  /**
   * StyleX overrides merged over the root — composed last so a caller wins.
   * The trigger inherits the root's `font-size`, so one override resizes the
   * whole header.
   *
   * @zh 合并在根元素之上的 StyleX 覆盖样式——最后合成，因此调用方总能获胜。触发器继承根元素的 `font-size`，一次覆盖即可调整整个标题行。
   */
  css?: StyleProp;
}

/**
 * `useControlled` returns a no-op setter while `open` is supplied, so a
 * controlled disclosure without `onOpenChange` can never open or close. The
 * types require the two props together, so that cannot ship.
 */
type DisclosureStateProps =
  | {
      /**
       * Controlled open state. Omit to let the component own it. Passing it
       * requires `onOpenChange` — while controlled, the component cannot
       * change its own state, so a disclosure with no handler would look
       * right and never open.
       *
       * @zh 受控的展开状态。省略时由组件自行管理。传入时必须同时提供 `onOpenChange`——受控期间组件无法自行改变状态，缺少回调的折叠面板看起来正常却永远无法展开。
       */
      open: boolean;
      /**
       * Called with the next state whenever the trigger toggles. Optional
       * when uncontrolled, required alongside `open`.
       *
       * @zh 每次触发器切换时，以下一个状态调用。非受控时可选，与 `open` 同时使用时为必填。
       */
      onOpenChange: (open: boolean) => void;
      defaultOpen?: undefined;
    }
  | {
      open?: undefined;
      /**
       * Called with the next state whenever the trigger toggles. Optional
       * when uncontrolled, required alongside `open`.
       *
       * @zh 每次触发器切换时，以下一个状态调用。非受控时可选，与 `open` 同时使用时为必填。
       */
      onOpenChange?: (open: boolean) => void;
      /**
       * Initial open state when uncontrolled. Not accepted alongside `open`.
       *
       * @default false
       * @zh 非受控时的初始展开状态。不可与 `open` 同时使用。
       */
      defaultOpen?: boolean;
    };

type DisclosureProps = DisclosureBaseProps & DisclosureStateProps;

/**
 * An expand/collapse section: a header row that toggles a panel beneath it,
 * wired with `aria-expanded` and `aria-controls`. The panel grows from the
 * header on a spring. Its lower edge and the content below it follow a moment
 * later, together, without layout work during the motion. The indicator turns
 * on the same spring. A
 * press during the motion reverses it from where it is. Under reduced motion,
 * the panel fades in place. The panel stays mounted and is `hidden` while it
 * rests closed, so render expensive contents conditionally yourself if you
 * need them deferred.
 */
export function Disclosure({
  summary,
  children,
  open: controlledOpen,
  defaultOpen,
  onOpenChange,
  icon,
  trailing,
  indicator,
  look = "plain",
  indent = false,
  css,
  ref,
  ...restProps
}: DisclosureProps) {
  const { open, triggerProps, panelProps } = useDisclosure({
    open: controlledOpen,
    defaultOpen,
    onOpenChange,
  });
  const resolvedIndicator =
    indicator === undefined ? <CaretDownIcon weight="bold" /> : indicator;

  const { panel, contentRef, progress } = useFlowPanel(open);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const { ref: flowRef, skin } = useFlowBlock({ surface: look === "card" });
  useBinding(indicatorRef, progress, {
    pose: (at) => ({ rotate: `${(at * 180).toFixed(2)}deg` }),
    reducedPose: () => ({}),
    rest: "clear",
  });

  return (
    <div
      {...restProps}
      ref={mergeRefs(ref, flowRef)}
      css={[typeRole.bodySmall, look === "card" && cardSurface.base, css]}
    >
      <button
        {...triggerProps}
        css={[
          buttonReset.base,
          look === "inline" ? a11y.focusRing : a11y.focusRingInset,
          corner.radius_2,
          styles.trigger,
          triggerLooks[look],
        ]}
      >
        {icon ? (
          <span css={styles.slot} aria-hidden>
            {icon}
          </span>
        ) : null}
        <span css={[styles.summary, look === "inline" && styles.summaryHug]}>
          {summary}
        </span>
        {trailing ? <span css={styles.trailing}>{trailing}</span> : null}
        {/* Truthiness, so `indicator={hasChildren && <Icon />}` drops the slot
            on a leaf row instead of leaving an empty box that misaligns the
            summary. */}
        {resolvedIndicator ? (
          <span
            ref={indicatorRef}
            css={[styles.slot, open && styles.indicatorOpen]}
            aria-hidden
          >
            {resolvedIndicator}
          </span>
        ) : null}
      </button>
      <div {...panelProps} {...panel}>
        <div
          ref={contentRef}
          css={[
            styles.content,
            panelLooks[look],
            indent && icon ? indentLooks[look] : null,
          ]}
        >
          {children}
        </div>
      </div>
      {skin}
    </div>
  );
}

const styles = stylex.create({
  trigger: {
    display: "flex",
    alignItems: "center",
    gap: controlSize._2,
    inlineSize: "100%",
    // Inherited so the root's type role (and any `css` override of it) drives
    // the header, the slots, and the caret together.
    fontSize: "inherit",
    fontWeight: font.weight_5,
    lineHeight: font.lineHeight_3,
    color: color.foreground,
    textAlign: "start",
  },
  // `em` boxes so every icon tracks the header's font-size.
  slot: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    inlineSize: "1em",
    blockSize: "1em",
    color: color.mutedForeground,
  },
  summary: {
    flexGrow: 1,
    // Let long summaries wrap instead of forcing the trigger wider.
    minInlineSize: 0,
  },
  summaryHug: {
    flexGrow: 0,
  },
  trailing: {
    flexShrink: 0,
    color: color.mutedForeground,
  },
  indicatorOpen: {
    rotate: "180deg",
  },
  // A margin on the first child must stay in this box. If it collapses through
  // the box, the clip cannot move it, and it stays until the panel is hidden.
  content: {
    display: "flow-root",
  },
});

const triggerLooks = stylex.create({
  plain: {
    paddingBlock: space._1,
  },
  card: {
    paddingBlock: space._2,
    paddingInline: space._3,
  },
  inline: {
    inlineSize: "fit-content",
    maxInlineSize: "100%",
    paddingBlock: space._1,
  },
});

const panelLooks = stylex.create({
  plain: {
    paddingBlockEnd: space._1,
  },
  card: {
    paddingBlock: space._2,
    paddingInline: space._3,
    borderBlockStartWidth: border.size_1,
    borderBlockStartStyle: "solid",
    borderBlockStartColor: color.border,
  },
  inline: {
    paddingBlockEnd: space._1,
  },
});

// The icon's slot is 1em wide, and the trigger's gap follows it.
const indentLooks = stylex.create({
  plain: {
    paddingInlineStart: {
      default: "1em",
      [breakpoints.md]: `calc(1em + ${controlSize._2})`,
    },
  },
  card: {
    paddingInlineStart: {
      default: `calc(${space._3} + 1em)`,
      [breakpoints.md]: `calc(${space._3} + 1em + ${controlSize._2})`,
    },
  },
  inline: {
    paddingInlineStart: {
      default: "1em",
      [breakpoints.md]: `calc(1em + ${controlSize._2})`,
    },
  },
});
