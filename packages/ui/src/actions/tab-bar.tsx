"use client";

import type { Icon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import { pointer } from "../breakpoints.stylex.ts";
import { color } from "../color.stylex.ts";
import { a11y } from "../primitives/a11y.stylex.ts";
import { corner } from "../primitives/corner.stylex.ts";
import { truncate } from "../primitives/layout.stylex.ts";
import { transition } from "../primitives/motion.stylex.ts";
import { typeModifier, typeRole } from "../primitives/type.stylex.ts";
import { glassSurface, glassTokens } from "../surfaces/glass-surface.stylex.ts";
import { controlSize, font, rhythm, shadow, space } from "../tokens.stylex.ts";
import type { StyleProp } from "../types.ts";
import { tabBarTokens, tabLink, tabMark } from "./tab-bar.stylex.ts";
import { useTabPress } from "./use-tab-press.ts";

/**
 * The contract of the link Slot. Everything the bar hands the Slot has to
 * reach the rendered anchor: `href` and `children`, `className` and `style`
 * (which carry the whole look), and the attributes in the rest — the
 * `aria-current` that names the current destination among them.
 *
 * @internal
 */
export interface TabBarLinkProps extends ComponentProps<"a"> {
  href: string;
}

/** @internal */
export function PlainAnchor(props: TabBarLinkProps) {
  return <a {...props} />;
}

const MAX_SHOWN_COUNT = 99;

/**
 * The text of a tab's count, or null where it shows no count.
 *
 * @internal
 */
export function countText(count: number | undefined) {
  if (count === undefined || !(count > 0)) return null;
  return count > MAX_SHOWN_COUNT
    ? `${String(MAX_SHOWN_COUNT)}+`
    : String(Math.floor(count));
}

/**
 * The mark at the top-end corner of a tab's icon: its count, or else its
 * badge. It goes in the icon, which a screen reader does not read, so put
 * `CountForReader` after the label.
 *
 * @internal
 */
export function IconMark({ item }: { item: TabBarItem }) {
  const count = countText(item.count);
  if (count !== null) {
    return (
      <span
        css={[
          typeRole.caption,
          typeModifier.numeric,
          corner.radius_round,
          tabMark.count,
        ]}
      >
        {count}
      </span>
    );
  }
  return item.badge ? <span css={tabMark.badge}>{item.badge}</span> : null;
}

/**
 * The count of a tab as hidden text, for the name of a tab whose count shows
 * on its icon.
 *
 * @internal
 */
export function CountForReader({ count }: { count: number | undefined }) {
  const text = countText(count);
  return text === null ? null : (
    <>
      {" "}
      <span css={a11y.srOnly}>{text}</span>
    </>
  );
}

/**
 * One destination in the bar.
 *
 * @internal
 */
export interface TabBarItem {
  /** Where the tab goes. Unique within the bar. */
  href: string;
  /** The tab's visible name. A label too long for its tab truncates. */
  label: ReactNode;
  /**
   * A Phosphor icon, drawn `fill` on the current tab and `bold` on the
   * others. Decorative: `label` names the tab.
   */
  icon: Icon;
  /** Marks the tab as the page the user is on, with `aria-current="page"`. */
  current?: boolean;
  /**
   * A small mark at the icon's top-end corner, such as a dot that says
   * something waits. Decorative: say what it means in `status`. A `count`
   * above 0 shows in its place.
   */
  badge?: ReactNode;
  /**
   * How many things wait at the destination, such as open to-dos. Above 0,
   * it shows at the end of a labelled row, and as a small counter at the
   * icon's top-end corner elsewhere, with `99+` above 99. It is part of the
   * tab's name.
   */
  count?: number;
  /**
   * Visually hidden text in a `role="status"` region inside the link, so it
   * is announced when it changes and is part of the tab's name — what the
   * `badge` means. Pass `null` while there is nothing to say, so that the
   * region is in place before the text arrives.
   */
  status?: ReactNode;
}

interface TabBarProps {
  /**
   * The destinations, in order. Each tab takes the same width, whatever the
   * length of its label. One with `current` set is the page the user is
   * on; with none set, no tab is marked.
   *
   * @zh 按顺序排列的目标页。每个标签页宽度相同，与标签文字的长短无关。设置了 `current` 的那一项就是访客所在的页面；都没有设置时，不标记任何标签页。
   */
  items: readonly TabBarItem[];
  /**
   * Accessible name for the `<nav>` landmark. Required — the package ships no
   * i18n, so the consumer supplies the localised string.
   *
   * @zh 为 `<nav>` 地标提供的可访问名称。因该包不内置 i18n 而设为必填，本地化字符串由使用方提供。
   */
  label: string;
  /**
   * An effect that the effect layer draws on the indicator. `"liquid"`, the
   * default, draws it as the SegmentedControl does: plain and solid at rest,
   * with a lit top edge only while a pointer is over the bar. In motion it is
   * liquid that pours to the tab, flows on for a moment and sets again. A
   * press on a tab pours it there at once, and a drag from that press moves it
   * across the tabs with inertia. When a drag ends, the release follows the
   * link of the tab under the indicator. A tap follows the tab's own link, as
   * a click does. The indicator stays on the tab it went to while that page
   * loads. Under reduced motion it crossfades to its place. `"none"` keeps the
   * plain Glass indicator, which a press and a drag move in the same way. The
   * effect draws only inside an `EffectLayerProvider` with WebGPU. Elsewhere,
   * and under forced colours, the bar looks and works as it does with
   * `"none"`.
   *
   * @zh 由效果层在指示块上绘制的效果。默认的 `"liquid"` 与分段控件的效果相同：静止时是普通的实心指示块，只有指针停在标签栏上时上缘才带光；运动时是液体，涌向该标签页，继续流动片刻后重新凝固。按下某个标签页时液体立即涌向该标签页，从这次按下开始拖动时它带着惯性在各标签页之间移动。拖动后松开，会打开其下方标签页的链接；轻触则与点击一样打开该标签页自身的链接。在页面加载期间，指示块停留在它去往的标签页上。减少动态效果时，它以交叉淡入淡出到位。`"none"` 保留普通的玻璃指示块，按下与拖动以同样的方式移动它。效果只在带有 WebGPU 的 `EffectLayerProvider` 之内绘制；在其它情况下以及强制颜色模式下，标签栏的外观与行为与 `"none"` 相同。
   */
  effect?: "liquid" | "none";
  /**
   * Link Slot — renders each tab. Defaults to a plain `<a>`; pass a framework
   * link (`next/link` and friends) to keep client-side navigation without
   * this package depending on a framework.
   *
   * Forward every prop it is handed onto the rendered anchor, or the tab
   * loses its look, its current state, or its place in the drag.
   *
   * @zh 链接插槽——负责渲染每个标签页。默认为原生 `<a>`；传入框架自带的链接组件（例如 `next/link`）即可保留客户端导航，且该包本身不依赖任何框架。
   *
   * 请把收到的每一个 prop 都转发到渲染出的锚点上，否则标签页会失去外观、当前状态，或无法参与拖动。
   */
  linkComponent?: ComponentType<TabBarLinkProps>;
  /**
   * StyleX styles merged over the bar's own — where the consumer places it,
   * such as fixed to the bottom of the screen.
   *
   * @zh 合并到标签栏自身样式之上的 StyleX 样式——由使用方决定它的位置，例如固定在屏幕底部。
   */
  css?: StyleProp;
}

/**
 * The top-level destinations of an app in a pill of Glass, each tab an icon
 * over a label and all of them the same width. A Glass indicator marks the
 * current tab, and a press can drag it to another, as on a SegmentedControl.
 * The tabs are links: Tab and Enter reach and follow them, and the current
 * one carries `aria-current="page"`. The bar does not place itself; pass
 * `css` to float it over the bottom of the screen. An app takes its tab bar
 * from `TabView`.
 *
 * @internal
 */
export function TabBar({
  items,
  label,
  effect = "liquid",
  linkComponent: LinkComponent = PlainAnchor,
  css,
}: TabBarProps) {
  const current = items.findIndex((item) => item.current === true);
  const track = useTabPress({ current, effect, surface: "tint" });

  return (
    <nav aria-label={label} css={[corner.radius_round, styles.bar, css]}>
      <div
        {...track.props}
        css={[glassSurface.base, corner.radius_round, track.css, styles.track]}
      >
        {track.shown >= 0 ? (
          <span
            {...track.indicator}
            css={[corner.radius_round, track.indicatorCss]}
          />
        ) : null}
        {/* `role="list"` survives the marker reset, which otherwise drops
            list semantics in Safari/VoiceOver. */}
        <ul role="list" css={styles.list}>
          {items.map((item, index) => {
            const isShown = index === track.shown;
            return (
              <li key={item.href} css={styles.item}>
                <LinkComponent
                  href={item.href}
                  aria-current={item.current === true ? "page" : undefined}
                  {...track.segment(index)}
                  {...stylex.props(
                    typeRole.caption,
                    a11y.touchTarget,
                    transition.colors,
                    corner.radius_round,
                    styles.link,
                    track.segmentCss(index),
                    isShown && tabLink.shown,
                    a11y.focusRingInset,
                  )}
                >
                  <span css={[styles.icon, track.contentCss]} aria-hidden>
                    <item.icon weight={isShown ? "fill" : "bold"} />
                    <IconMark item={item} />
                  </span>
                  <span css={[truncate.base, styles.label, track.contentCss]}>
                    {item.label}
                  </span>
                  <CountForReader count={item.count} />
                  {item.status === undefined ? null : (
                    <>
                      {" "}
                      <span css={a11y.srOnly} role="status">
                        {item.status}
                      </span>
                    </>
                  )}
                </LinkComponent>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

const styles = stylex.create({
  // The Glass casts only a small shadow. A bar that floats over the content
  // needs a deeper one, so the frame casts it.
  bar: {
    display: "block",
    boxShadow: shadow._4,
  },
  // Text and large amounts scroll behind the labels. A deeper blur and a
  // fill tinted with the surface colour keep the content from competing
  // with them.
  track: {
    [glassTokens.blur]: "24px",
    [glassTokens.fill]: `color-mix(in srgb, ${color.card} 30%, ${color.glass})`,
    display: "flex",
    blockSize: tabBarTokens.blockSize,
    padding: space._0,
  },
  list: {
    display: "flex",
    flexGrow: 1,
    minInlineSize: 0,
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  // A non-wrapping label's min-content width blocks an even flex split,
  // even with `flexBasis: 0`. `minInlineSize: 0` fixes it, so a label
  // truncates before it makes its tab wider than the others.
  item: {
    display: "flex",
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minInlineSize: 0,
  },
  link: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: rhythm.inline,
    flexGrow: 1,
    minInlineSize: 0,
    paddingInline: space._0,
    color: {
      default: color.mutedForeground,
      ":hover": { default: null, [pointer.canHover]: color.foreground },
    },
    backgroundColor: {
      default: "transparent",
      ":hover": { default: null, [pointer.canHover]: color.accent },
    },
    fontWeight: font.weight_5,
    textDecoration: "none",
    // A press on a tab can drag the indicator, so it does not select the
    // label.
    userSelect: "none",
  },
  icon: {
    position: "relative",
    display: "inline-flex",
    fontSize: controlSize._5,
  },
  // Pairs with `truncate.base`: the ellipsis engages only once the label
  // can shrink below its min-content width.
  label: {
    maxInlineSize: "100%",
    minInlineSize: 0,
    letterSpacing: font.trackingTight,
  },
});
