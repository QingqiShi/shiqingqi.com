"use client";

import * as stylex from "@stylexjs/stylex";
import type { PropsWithChildren } from "react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { RemoveScroll } from "react-remove-scroll";
import { clamp } from "../clamp.ts";
import { color } from "../color.stylex.ts";
import { EffectCarrier } from "../effect-layer/effect-carrier.tsx";
import { useEffectCover } from "../effect-layer/use-effect-cover.ts";
import { useEffectSticky } from "../effect-layer/use-effect-sticky.ts";
import { useScrollRegion } from "../effect-layer/use-scroll-region.ts";
import { useControlled } from "../hooks/use-controlled.ts";
import { mergeRefs } from "../merge-refs.ts";
import {
  duration,
  easing,
  motionConstants,
} from "../primitives/motion.stylex.ts";
import { pageGutter } from "../primitives/page-column.stylex.ts";
import { typeRole } from "../primitives/type.stylex.ts";
import { headerControlsTokens } from "../shells/header-controls.stylex.ts";
import { tabViewTokens } from "../shells/tab-view.stylex.ts";
import { FixedContainerContent } from "../surfaces/fixed-container-content.tsx";
import { observeViewport } from "../surfaces/observe-viewport.ts";
import { popoverSurface } from "../surfaces/popover-surface.stylex.ts";
import { ProgressiveBlur } from "../surfaces/progressive-blur.tsx";
import {
  border,
  controlSize,
  layer,
  safeArea,
  space,
} from "../tokens.stylex.ts";
import { Button, type ButtonFormProps } from "./button.tsx";
import { MenuPopupRoleContext } from "./menu-popup-role-context.ts";
import {
  cornerOpensUpward,
  sheetOpensUpward,
  useMenuCap,
} from "./use-menu-cap.ts";
import { useMenuEscape } from "./use-menu-escape.ts";
import { useRovingFocus } from "./use-roving-focus.ts";
import { useSurfaceMorph } from "./use-surface-morph.ts";

// Long reach, modest radius: the ramp is gradual, so the blur reads as the
// page losing focus, not a ring.
const BLUR_REACH_PX = 96;
const BLUR_RADIUS_PX = 12;

interface MenuButtonBaseProps {
  /**
   * The trigger's visible label, repeated at the top of the popup as its
   * title. It names the popup through `aria-labelledby`, so the repeat is
   * `aria-hidden`. With no label the popup is named by the trigger itself.
   *
   * @zh 触发按钮的可见标签，并在弹层顶部重复一次作为标题。它通过 `aria-labelledby` 为弹层命名，因此重复的那份标记为 `aria-hidden`。没有标签时，弹层由触发按钮本身命名。
   */
  children?: ReactNode;
  /**
   * Props forwarded to the trigger `Button` (e.g. `icon`, `look`, `disabled`).
   *
   * @zh 转发给触发 `Button` 的 props（例如 `icon`、`look`、`disabled`）。
   */
  buttonProps: Partial<ButtonFormProps>;
  /**
   * Content rendered into the expanded popup.
   *
   * @zh 渲染进展开弹层的内容。
   */
  menuContent: ReactNode;
  /**
   * Which of the trigger's logical corners the menu expands from, or
   * `"sheet"` to span the bar the trigger sits in. Pick a corner that grows
   * the menu back across the trigger, since one that overhangs the viewport
   * edge stays in the page's scrollable area even while the menu is closed.
   * A menu that opens across a screen edge moves back in, one gutter from it.
   * A corner menu with too little room above or below its trigger grows the
   * other way when there is more room there, and a menu taller than the room
   * scrolls inside itself.
   *
   * @zh 菜单从触发元素的哪个逻辑角展开，或使用 `"sheet"` 横跨触发按钮所在的工具栏。请选择朝触发按钮方向展开的角——若某个角会让菜单探出视口边缘，菜单即便处于关闭状态，也会一直占据页面的可滚动区域。展开时越过屏幕边缘的菜单会移回屏幕内，离边缘一个边距。从角展开的菜单若在触发按钮上方或下方放不下，而另一侧空间更大，就改向另一侧展开；比可用空间还高的菜单在自身内部滚动。
   */
  position?: "topRight" | "topLeft" | "bottomLeft" | "bottomRight" | "sheet";
  /**
   * Disable the menu trigger.
   *
   * @zh 禁用触发按钮。
   */
  disabled?: boolean;
  /**
   * ARIA role for the popup content. `"menu"` moves focus into the popup on
   * open and roves its `role="menuitem"` children; `"group"` leaves focus on
   * the trigger and the arrow keys to the browser — use it when the popup
   * holds controls rather than commands, so it isn't announced as an empty
   * menu.
   *
   * @zh 弹层内容的 ARIA 角色。`"menu"` 会在打开时把焦点移入弹层，并在其 `role="menuitem"` 子元素间移动焦点；`"group"` 让焦点留在触发按钮上，方向键交还浏览器——弹层装的是控件而非命令时使用，避免被宣读为空菜单。
   */
  popupRole?: "menu" | "group";
}

/**
 * A controlled menu whose parent never hears about the toggle is a dead
 * control: `useControlled` hands back a no-op setter while `open` is supplied,
 * so without `onOpenChange` nothing can ever close it.
 */
type MenuButtonStateProps =
  | {
      /**
       * Controlled open state. Requires `onOpenChange`.
       *
       * @zh 受控的展开状态。类型要求同时提供 onOpenChange，因为父组件收不到通知的受控菜单永远无法关闭。
       */
      open: boolean;
      /**
       * Called with the next state on every open or close.
       *
       * @zh 每次展开和关闭时以下一状态调用，无论由什么触发。
       */
      onOpenChange: (open: boolean) => void;
    }
  | {
      open?: undefined;
      /**
       * Called with the next state on every open or close.
       *
       * @zh 每次展开和关闭时以下一状态调用，无论由什么触发。
       */
      onOpenChange?: (open: boolean) => void;
    };

type MenuButtonProps = MenuButtonBaseProps & MenuButtonStateProps;

/**
 * How far a corner menu moves sideways so that, open, it stays one page gutter
 * from both screen edges. The menu is measured from where it would sit without
 * its current move. Where the menu is wider than the screen, its left edge
 * stays in view.
 */
function inlineShiftIntoView(menu: HTMLElement) {
  const { left, width } = menu.getBoundingClientRect();
  const computed = getComputedStyle(menu);
  const px = (value: string) => Number.parseFloat(value) || 0;
  const unshifted = left - px(computed.marginLeft);
  const fitted = clamp(
    unshifted,
    px(computed.scrollMarginLeft),
    document.documentElement.clientWidth -
      px(computed.scrollMarginRight) -
      width,
  );
  return fitted - unshifted;
}

/** A button that expands into a menu. */
export function MenuButton({
  children,
  buttonProps,
  menuContent,
  position = "topRight",
  disabled,
  popupRole = "menu",
  open: controlledOpen,
  onOpenChange,
}: PropsWithChildren<MenuButtonProps>) {
  const [isMenuShown, setInternalMenuShown] = useControlled({
    controlled: controlledOpen,
    defaultValue: false,
  });
  const setIsMenuShown = (next: boolean) => {
    setInternalMenuShown(next);
    onOpenChange?.(next);
  };
  const isSheet = position === "sheet";
  const side =
    position === "topLeft" || position === "bottomLeft" ? "Left" : "Right";
  const growsUp = position === "bottomLeft" || position === "bottomRight";
  const [opensUpward, setOpensUpward] = useState(growsUp);
  const [inlineShift, setInlineShift] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const coverRef = useEffectCover();
  const region = useScrollRegion();
  const { scroller, content } = region;
  const popupRefs = mergeRefs(popupRef, coverRef, scroller);

  const targetId = useId();
  const popupId = `${targetId}-popup`;

  useMenuCap({ menuRef, frameRef, popupRef, isMenuShown, opensUpward });
  // After the cap, so that the morph measures the capped size.
  useSurfaceMorph({ frameRef, surfaceRef, targetId, isMenuShown });

  const onMenuKeyDown = useRovingFocus({
    popupRef,
    isMenuShown,
    enabled: popupRole === "menu",
  });

  useEffect(() => {
    const menu = menuRef.current;
    if (!isMenuShown || isSheet || !menu) return;
    return observeViewport(() => {
      setInlineShift(inlineShiftIntoView(menu));
    });
  }, [isMenuShown, isSheet]);

  const outsideClickedRef = useRef(false);
  useEffect(() => {
    if (isMenuShown) {
      outsideClickedRef.current = false;
    }
  }, [isMenuShown]);

  // Safari does not focus a link or a button on a press: it moves focus to
  // the nearest focusable ancestor, or clears it. If the menu closes on that
  // blur, it is inert before the click, and the pressed item never gets the
  // click. A key ends the press, so that a Tab out of the menu closes it.
  const pressBeganInMenuRef = useRef(false);
  useEffect(() => {
    if (!isMenuShown) return;
    pressBeganInMenuRef.current = false;
    const trackPress = (event: PointerEvent) => {
      pressBeganInMenuRef.current =
        event.target instanceof Node &&
        menuRef.current?.contains(event.target) === true;
    };
    const endPress = () => {
      pressBeganInMenuRef.current = false;
    };
    document.addEventListener("pointerdown", trackPress, true);
    document.addEventListener("keydown", endPress, true);
    return () => {
      document.removeEventListener("pointerdown", trackPress, true);
      document.removeEventListener("keydown", endPress, true);
    };
  }, [isMenuShown]);

  // Escape and backdrop click restore focus to the trigger. onBlur doesn't:
  // by then focus has already moved to wherever the user tabbed.
  // `preventScroll`, because the trigger is on screen under its own open menu,
  // yet a trigger in a scroller's sticky chrome sits inside that scroller's
  // scroll-padding — the default reveal scrolls the scroller and cannot ever
  // satisfy it.
  const closeAndRestoreFocus = () => {
    setIsMenuShown(false);
    document.getElementById(targetId)?.focus({ preventScroll: true });
  };
  const closeOnEscape = useMenuEscape({
    containerRef,
    isMenuShown,
    close: closeAndRestoreFocus,
  });

  // A parent that closes the menu leaves focus in a box that is about to go
  // inert, so the trigger takes it back. Focus that has already landed on an
  // element outside the menu is the visitor's own move — usually a Tab out —
  // and must stay where it is.
  const wasMenuShownRef = useRef(isMenuShown);
  useEffect(() => {
    const wasMenuShown = wasMenuShownRef.current;
    wasMenuShownRef.current = isMenuShown;
    if (!wasMenuShown || isMenuShown) return;
    const focused = document.activeElement;
    if (focused !== document.body && !containerRef.current?.contains(focused)) {
      return;
    }
    document.getElementById(targetId)?.focus({ preventScroll: true });
  }, [isMenuShown, targetId]);

  return (
    <div
      css={[styles.container, isSheet && styles.staticContainer]}
      ref={containerRef}
      onKeyDown={(e) => {
        if (!closeOnEscape(e)) onMenuKeyDown(e);
      }}
      onBlur={(e) => {
        if (
          isMenuShown &&
          !containerRef.current?.contains(e.relatedTarget) &&
          !outsideClickedRef.current &&
          !pressBeganInMenuRef.current
        ) {
          setIsMenuShown(false);
        }
      }}
    >
      {/* Must stay inside the container: a blur around the trigger's group
            measures the container's siblings. */}
      {isMenuShown && (
        <div
          css={styles.backdrop}
          aria-hidden="true"
          onClick={() => {
            outsideClickedRef.current = true;
            closeAndRestoreFocus();
          }}
        />
      )}
      <FixedContainerContent>
        <Button
          {...buttonProps}
          aria-expanded={isMenuShown}
          aria-haspopup={popupRole === "menu" ? "menu" : undefined}
          aria-controls={popupId}
          onClick={(event) => {
            buttonProps.onClick?.(event);
            const menu = menuRef.current;
            const frame = frameRef.current;
            const popup = popupRef.current;
            if (isSheet) {
              setOpensUpward(sheetOpensUpward(event.currentTarget));
            } else if (menu && frame && popup) {
              setInlineShift(inlineShiftIntoView(menu));
              setOpensUpward(
                cornerOpensUpward({
                  trigger: event.currentTarget,
                  menu,
                  frame,
                  popup,
                  growsUp,
                }),
              );
            }
            setIsMenuShown(true);
          }}
          disabled={disabled ?? buttonProps.disabled}
          id={targetId}
          labelId={`${targetId}-label`}
        >
          {children && <span>{children}</span>}
        </Button>
      </FixedContainerContent>
      <div
        ref={menuRef}
        css={[
          styles.menuContainer,
          isSheet && [styles.sheet, opensUpward && styles.sheetAbove],
          !isSheet && styles[`${opensUpward ? "bottom" : "top"}${side}`],
          inlineShift !== 0 && dynamicStyles.inlineShift(inlineShift),
        ]}
        inert={!isMenuShown}
      >
        {/* Wraps the frame, not the container, so corner insets anchor the
              popup's box, not the blur's. isOnPlane=false: a popup covers its
              surrounding chrome, so its blur must paint above that chrome,
              not on the shared Blur plane. */}
        <ProgressiveBlur
          reach={BLUR_REACH_PX}
          radius={BLUR_RADIUS_PX}
          isShown={isMenuShown}
          isOnPlane={false}
        >
          {/* The blur's slot hands pointer events back on, so the frame
                switches them off again while closed. */}
          <div
            ref={frameRef}
            css={[styles.frame, !isMenuShown && styles.hidden]}
          >
            <div
              ref={surfaceRef}
              css={[
                popoverSurface.base,
                styles.surface,
                isMenuShown && styles.surfaceShown,
              ]}
            />
            {/* The blur's fixed box lags the compositor by a frame, so the
                  page must not scroll under an open menu. This RemoveScroll
                  also sets the CSS var `HeaderFooterLayout` reads for its own
                  scrollbar compensation. */}
            <RemoveScroll
              ref={popupRefs}
              enabled={isMenuShown}
              allowPinchZoom
              forwardProps
            >
              <div
                id={popupId}
                role={popupRole}
                aria-labelledby={children ? `${targetId}-label` : targetId}
                css={[
                  popoverSurface.inner,
                  styles.content,
                  isMenuShown && styles.contentShown,
                ]}
              >
                <div ref={content} css={styles.menuBody}>
                  <EffectCarrier value={region}>
                    {/* Hidden: aria-labelledby already names the popup, and
                          a bare node here would be invalid inside
                          role="menu". */}
                    {children && <MenuTitle>{children}</MenuTitle>}
                    <MenuPopupRoleContext value={popupRole}>
                      {menuContent}
                    </MenuPopupRoleContext>
                  </EffectCarrier>
                </div>
              </div>
            </RemoveScroll>
          </div>
        </ProgressiveBlur>
      </div>
    </div>
  );
}

/**
 * The title is in the carrier of the popup, so in a menu that scrolls it
 * sticks to the menu and not to the page.
 */
function MenuTitle({ children }: { children: ReactNode }) {
  const sticky = useEffectSticky();
  const { ref, css } = sticky;
  return (
    <div
      ref={ref}
      css={[
        typeRole.controlCaption,
        styles.menuTitle,
        styles.stickyMenuTitle,
        css,
      ]}
      aria-hidden
    >
      <EffectCarrier value={sticky}>{children}</EffectCarrier>
    </div>
  );
}

const styles = stylex.create({
  container: {
    position: "relative",
    display: "inline-block",
  },
  // `raised`, not `overlay`: the menu belongs to the page, so it lifts over the
  // content around it but stays under the chrome. A page can isolate itself, so
  // no plane could lift it over a shell's chrome anyway: an open menu keeps
  // clear of it instead.
  menuContainer: {
    position: "absolute",
    zIndex: layer.raised,
    // Not to scroll by: the page gutter and the room the chrome leaves at the
    // top and the bottom of the screen resolve here to pixels, safe area
    // included, for `inlineShiftIntoView` and `useMenuCap` to read. The gutter
    // tokens hold the left and the right safe-area insets, so they go on the
    // physical sides.
    scrollMarginLeft: pageGutter.inlineStart,
    scrollMarginRight: pageGutter.inlineEnd,
    scrollMarginTop: `calc(${space._3} + max(${headerControlsTokens.clearance}, ${safeArea.blockStart}))`,
    scrollMarginBottom: `calc(${space._3} + max(${tabViewTokens.barClearance}, env(safe-area-inset-bottom)))`,
  },
  hidden: {
    pointerEvents: "none",
  },
  // This box is what the morph, the cap, and the blur all measure.
  frame: {
    position: "relative",
  },
  // The only element that animates geometry. It has no children, so the
  // browser lays out and paints one box per frame.
  surface: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
    boxSizing: "border-box",
    opacity: 0,
  },
  surfaceShown: {
    opacity: 1,
  },
  // Sits at its final size from the start and only fades, so the type never
  // scales. The margin puts it inside the surface's hairline, so a sticky title
  // painting its own background never covers the edge. A menu can outgrow the
  // room on the side it opens into, so it scrolls itself; `contain` keeps a
  // flick that reaches the end from scrolling the page behind.
  content: {
    position: "relative",
    margin: border.size_1,
    overflowX: "hidden",
    overflowY: "auto",
    overscrollBehavior: "contain",
    opacity: 0,
    filter: {
      default: "blur(5px)",
      [motionConstants.REDUCED_MOTION]: "none",
    },
    transitionProperty: {
      default: "opacity, filter",
      [motionConstants.REDUCED_MOTION]: "opacity",
    },
    transitionTimingFunction: {
      default: easing.easeOut,
      [motionConstants.REDUCED_MOTION]: easing.easeInOut,
    },
    transitionDuration: {
      default: duration._100,
      [motionConstants.REDUCED_MOTION]: duration._150,
    },
  },
  contentShown: {
    opacity: 1,
    filter: {
      default: "blur(0px)",
      [motionConstants.REDUCED_MOTION]: "none",
    },
    transitionDuration: {
      default: duration._200,
      [motionConstants.REDUCED_MOTION]: duration._150,
    },
    // The delay lets the surface grow first.
    transitionDelay: {
      default: duration._100,
      [motionConstants.REDUCED_MOTION]: "0s",
    },
  },
  menuTitle: {
    paddingBlockStart: controlSize._2,
    paddingBlockEnd: controlSize._1,
    paddingInline: controlSize._3,
    color: color.mutedForeground,
  },
  topRight: {
    insetBlockStart: 0,
    insetInlineEnd: 0,
  },
  topLeft: {
    insetBlockStart: 0,
    insetInlineStart: 0,
  },
  bottomLeft: {
    insetBlockEnd: 0,
    insetInlineStart: 0,
  },
  bottomRight: {
    insetBlockEnd: 0,
    insetInlineEnd: 0,
  },
  // Sheet mode takes the trigger's wrapper out of the positioning chain so the
  // popup resolves against the bar the trigger sits in.
  staticContainer: {
    position: "static",
  },
  // Absolute, not fixed: a fixed box with auto block insets keeps its static
  // position, so on a sticky bar the sheet would render off-screen.
  sheet: {
    insetBlockStart: 0,
    insetInlineStart: pageGutter.inlineStart,
    insetInlineEnd: pageGutter.inlineEnd,
  },
  // A Sheet opens away from the nearer viewport edge, so one on a bar at the
  // foot of the viewport grows up over the bar instead of down off the screen.
  sheetAbove: {
    insetBlockStart: "auto",
    insetBlockEnd: 0,
  },
  // z-index required: `Button`'s resting `transform`/`filter` makes every
  // button its own stacking context, which would otherwise paint over this
  // heading while scrolling past. This is the plane of the stuck title. The
  // css of `useEffectSticky` comes after it.
  stickyMenuTitle: {
    position: "sticky",
    insetBlockStart: 0,
    backgroundColor: color.popover,
    zIndex: layer.raised,
  },
  // A menu is a Scroll region of the effect layer, and this box holds its
  // <canvas> elements. The stuck title rises over them.
  menuBody: {
    position: "relative",
  },
  // Relies on `position: fixed` resolving to the viewport: a `transform`,
  // `filter`, `contain`, or `will-change: transform` on any ancestor silently
  // breaks outside-click dismissal. The same ancestor property also clips and
  // moves the blur's fixed box.
  backdrop: {
    position: "fixed",
    inset: 0,
    zIndex: layer.raised,
  },
});

// A margin and not a transform, because a transform on an ancestor moves and
// clips the blur's fixed box. The rect it comes from is physical, so the
// margins are physical too. One of the two insets is auto, so only the margin
// on the anchored side moves the menu.
const dynamicStyles = stylex.create({
  inlineShift: (shift: number) => ({
    marginLeft: `${String(shift)}px`,
    marginRight: `${String(-shift)}px`,
  }),
});
