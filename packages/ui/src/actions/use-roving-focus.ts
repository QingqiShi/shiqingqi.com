import { useEffect, type KeyboardEvent, type RefObject } from "react";
import { isFocusable } from "../focus/is-focusable.ts";

/**
 * Returns the popup's menu items in tree order, skipping items that `focus()`
 * cannot reach (not rendered, inert, or natively disabled). An `aria-disabled`
 * item stays navigable, per the WAI-ARIA APG for composite widgets.
 *
 * @see https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/#kbd_disabled_controls
 */
function getMenuItems(popup: HTMLElement) {
  return [...popup.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter(
    (item) => isFocusable(item),
  );
}

/**
 * Focuses the item with `preventScroll`, because the browser's own scroll can
 * also move scrollers outside the popup. Only the popup may scroll, so this
 * function scrolls it by hand to show the item.
 */
function focusItem(item: HTMLElement, popup: HTMLElement) {
  item.focus({ preventScroll: true });
  const itemRect = item.getBoundingClientRect();
  const popupRect = popup.getBoundingClientRect();
  if (itemRect.top < popupRect.top) {
    popup.scrollTop -= popupRect.top - itemRect.top;
  } else if (itemRect.bottom > popupRect.bottom) {
    popup.scrollTop += itemRect.bottom - popupRect.bottom;
  }
}

/**
 * Keyboard navigation for a menu. When the menu opens, it focuses the item
 * marked `data-menu-autofocus="true"`, or else the first item. It returns the
 * handler for ArrowDown, ArrowUp, Home and End, for the element that wraps the
 * popup.
 *
 * @internal
 */
export function useRovingFocus({
  popupRef,
  isMenuShown,
  enabled,
}: {
  popupRef: RefObject<HTMLElement | null>;
  isMenuShown: boolean;
  enabled: boolean;
}) {
  useEffect(() => {
    if (!isMenuShown || !enabled) return;
    const popup = popupRef.current;
    if (!popup) return;
    const items = getMenuItems(popup);
    const target =
      items.find((item) => item.dataset.menuAutofocus === "true") ??
      items.at(0);
    if (target) focusItem(target, popup);
  }, [popupRef, isMenuShown, enabled]);

  return (e: KeyboardEvent<HTMLElement>) => {
    if (!enabled || !isMenuShown) return;
    if (
      e.key !== "ArrowDown" &&
      e.key !== "ArrowUp" &&
      e.key !== "Home" &&
      e.key !== "End"
    ) {
      return;
    }

    const popup = popupRef.current;
    if (!popup) return;
    const items = getMenuItems(popup);
    if (items.length === 0) return;

    e.preventDefault();
    e.stopPropagation();

    const currentIndex = items.findIndex(
      (item) => item === document.activeElement,
    );

    if (e.key === "ArrowDown") {
      const next =
        currentIndex === -1
          ? items[0]
          : items[(currentIndex + 1) % items.length];
      focusItem(next, popup);
    } else if (e.key === "ArrowUp") {
      const prev =
        currentIndex === -1
          ? items[items.length - 1]
          : items[(currentIndex - 1 + items.length) % items.length];
      focusItem(prev, popup);
    } else if (e.key === "Home") {
      focusItem(items[0], popup);
    } else {
      focusItem(items[items.length - 1], popup);
    }
  };
}
