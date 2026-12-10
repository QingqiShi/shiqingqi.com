"use client";

import * as stylex from "@stylexjs/stylex";
import type { PropsWithChildren } from "react";
import {
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { clamp } from "../clamp.ts";
import { useControlled } from "../hooks/use-controlled.ts";
import { FixedContainerContent } from "../surfaces/fixed-container-content.tsx";
import { observeViewport } from "../surfaces/observe-viewport.ts";
import type { BoxOffset } from "../surfaces/place-fixed-box.ts";
import { Portal } from "../surfaces/portal.tsx";
import { SheetBoundaryContext } from "../surfaces/sheet-boundary-context.ts";
import { Button, type ButtonFormProps } from "./button.tsx";
import { MenuPopup } from "./menu-popup.tsx";
import { moveMenuTab } from "./move-menu-tab.ts";
import { placeMenuAnchor } from "./place-menu-anchor.ts";
import {
  cornerOpensUpward,
  sheetOpensUpward,
  useMenuCap,
} from "./use-menu-cap.ts";
import { useMenuEscape } from "./use-menu-escape.ts";
import { useRovingFocus } from "./use-roving-focus.ts";
import { useSurfaceMorph } from "./use-surface-morph.ts";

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
   * `"sheet"` to span the bar the trigger sits in. Pick a corner from which the
   * menu grows back across the trigger. A menu that would open across a screen
   * edge moves back in, to one gutter from the edge. The menu opens over the
   * page and its chrome, such as a tab bar. A corner menu with too little room
   * above or below its trigger grows the other way when there is more room
   * there. A menu taller than the room scrolls inside itself.
   *
   * @zh 菜单从触发元素的哪个逻辑角展开，或使用 `"sheet"` 横跨触发按钮所在的工具栏。请选择朝触发按钮方向展开的角。展开时越过屏幕边缘的菜单会移回屏幕内，离边缘一个边距。菜单浮在页面及其外框（例如标签栏）之上。从角展开的菜单若在触发按钮上方或下方放不下，而另一侧空间更大，就改向另一侧展开；比可用空间还高的菜单在自身内部滚动。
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
   * open and moves it between the `role="menuitem"` children with the arrow
   * keys. `"group"` leaves focus on the trigger and leaves the arrow keys to
   * the browser. Use `"group"` when the popup holds controls rather than
   * commands, so that a screen reader does not announce an empty menu.
   *
   * @zh 弹层内容的 ARIA 角色。`"menu"` 会在打开时把焦点移入弹层，并在其 `role="menuitem"` 子元素间移动焦点；`"group"` 让焦点留在触发按钮上，方向键交还浏览器——弹层装的是控件而非命令时使用，避免被宣读为空菜单。
   */
  popupRole?: "menu" | "group";
}

/**
 * A controlled menu needs `onOpenChange`. While `open` is supplied,
 * `useControlled` returns a no-op setter, so without `onOpenChange` nothing
 * can close the menu.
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
 * How far a corner menu moves sideways so that, when open, it stays one page
 * gutter inside both screen edges. The measurement uses the position that the
 * menu would have without its current move. When the menu is wider than the
 * screen, its left edge stays in view.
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
  const anchorRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const anchorOffsetRef = useRef<BoxOffset | null>(null);
  const boundary = use(SheetBoundaryContext);

  const targetId = useId();
  const popupId = `${targetId}-popup`;

  const isInMenu = (node: EventTarget | null) =>
    node instanceof Node &&
    (containerRef.current?.contains(node) === true ||
      anchorRef.current?.contains(node) === true);

  // A menu in `"sheet"` position spans the bar the trigger sits in: the
  // nearest positioned box around it.
  const placeAnchor = () => {
    const anchor = anchorRef.current;
    const container = containerRef.current;
    if (!anchor || !container) return;
    const target = isSheet ? (container.offsetParent ?? container) : container;
    anchorOffsetRef.current = placeMenuAnchor(
      anchor,
      target,
      anchorOffsetRef.current,
    );
  };

  // Runs before the cap and the morph, which measure the menu where it is
  // placed. It also covers a parent that opens the menu without a click, and a
  // trigger that moves while the menu is open, such as in a scroller that
  // scrolls on its own.
  useLayoutEffect(() => {
    if (!isMenuShown) return;
    placeAnchor();
    return observeViewport(placeAnchor);
  });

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

  // On a press, Safari does not focus a link or a button. It moves focus to
  // the nearest focusable ancestor, or clears it. If the menu closed on that
  // blur, it would be inert before the click, and the pressed item would never
  // get the click. So a blur during a press that began in the menu does not
  // close it. A key ends the press, so that a Tab out of the menu closes it.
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

  // Escape and a backdrop click restore focus to the trigger. onBlur does
  // not, because by then focus has already moved to wherever the user tabbed.
  // `preventScroll` is set because the trigger is on screen under its own open
  // menu. A trigger in a scroller's sticky chrome sits inside that scroller's
  // scroll padding, so the default scroll into view would scroll the scroller
  // and never finish.
  const closeAndRestoreFocus = () => {
    setIsMenuShown(false);
    document.getElementById(targetId)?.focus({ preventScroll: true });
  };
  const closeOnEscape = useMenuEscape({
    containerRef,
    isMenuShown,
    close: closeAndRestoreFocus,
  });

  // When a parent closes the menu, focus stays in a box that is about to
  // go inert, so the trigger takes it back. Focus that has already landed on an
  // element outside the menu is the user's own move, usually a Tab out, and
  // must stay where it is.
  const wasMenuShownRef = useRef(isMenuShown);
  useEffect(() => {
    const wasMenuShown = wasMenuShownRef.current;
    wasMenuShownRef.current = isMenuShown;
    if (!wasMenuShown || isMenuShown) return;
    const focused = document.activeElement;
    if (focused !== document.body && !isInMenu(focused)) return;
    document.getElementById(targetId)?.focus({ preventScroll: true });
  }, [isMenuShown, targetId]);

  const placement = isSheet
    ? opensUpward
      ? "sheetAbove"
      : "sheet"
    : (`${opensUpward ? "bottom" : "top"}${side}` as const);
  const popup = (
    <MenuPopup
      anchorRef={anchorRef}
      menuRef={menuRef}
      frameRef={frameRef}
      surfaceRef={surfaceRef}
      popupRef={popupRef}
      isMenuShown={isMenuShown}
      placement={placement}
      inlineShift={isSheet ? 0 : inlineShift}
      popupId={popupId}
      popupRole={popupRole}
      labelledBy={children ? `${targetId}-label` : targetId}
      title={children}
      menuContent={menuContent}
      onBackdropClick={() => {
        outsideClickedRef.current = true;
        closeAndRestoreFocus();
      }}
    />
  );

  return (
    <div
      css={styles.container}
      ref={containerRef}
      onKeyDown={(e) => {
        if (closeOnEscape(e)) return;
        if (
          moveMenuTab(e, document.getElementById(targetId), popupRef.current)
        ) {
          return;
        }
        onMenuKeyDown(e);
      }}
      onBlur={(e) => {
        if (
          isMenuShown &&
          !isInMenu(e.relatedTarget) &&
          !outsideClickedRef.current &&
          !pressBeganInMenuRef.current
        ) {
          setIsMenuShown(false);
        }
      }}
    >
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
            placeAnchor();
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
      {boundary === undefined ? (
        <Portal target={undefined}>{popup}</Portal>
      ) : (
        boundary !== null && createPortal(popup, boundary)
      )}
    </div>
  );
}

const styles = stylex.create({
  container: {
    display: "inline-block",
  },
});
