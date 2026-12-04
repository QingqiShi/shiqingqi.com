import { useLayoutEffect, type RefObject } from "react";
import { observeViewport } from "../surfaces/observe-viewport.ts";

/**
 * The part of the viewport, in px, that an open menu may fill: clear of the
 * screen edges and of the shell's chrome, such as a tab bar. The edges come
 * from the menu's own block scroll margins, which resolve them to pixels.
 */
function viewportRoom(menu: HTMLElement) {
  const computed = getComputedStyle(menu);
  return {
    top: Number.parseFloat(computed.scrollMarginTop) || 0,
    bottom:
      window.innerHeight -
      (Number.parseFloat(computed.scrollMarginBottom) || 0),
  };
}

/** The least share of the viewport a Sheet needs under its bar to open down. */
const SHEET_ROOM_BELOW = 1 / 3;

/**
 * A Sheet spans its bar and grows into the room beside it, so it opens away
 * from the nearer viewport edge: down from a bar at the top, up from a bar at
 * the foot. The share above is generous on purpose — a bar in mid-page has
 * room either way, and it keeps opening down.
 *
 * @internal
 */
export function sheetOpensUpward(trigger: HTMLElement) {
  const roomBelow = window.innerHeight - trigger.getBoundingClientRect().top;
  return roomBelow < window.innerHeight * SHEET_ROOM_BELOW;
}

/**
 * Whether a corner menu grows up from its trigger. It keeps the corner it was
 * given while it fits on that side, and opens the other way when it does not
 * and there is more room there.
 *
 * @internal
 */
export function cornerOpensUpward({
  trigger,
  menu,
  frame,
  popup,
  growsUp,
}: {
  trigger: HTMLElement;
  menu: HTMLElement;
  frame: HTMLElement;
  popup: HTMLElement;
  growsUp: boolean;
}) {
  const room = viewportRoom(menu);
  const { top, bottom } = trigger.getBoundingClientRect();
  const height = frame.offsetHeight - popup.clientHeight + popup.scrollHeight;
  const roomUp = bottom - room.top;
  const roomDown = room.bottom - top;
  const [given, other] = growsUp ? [roomUp, roomDown] : [roomDown, roomUp];
  return height > given && other > given ? !growsUp : growsUp;
}

/**
 * Caps the popup to the room left on the side it opens into, so that a menu
 * taller than that room scrolls inside itself, remeasured while a sticky bar
 * slides. Writes to the node, not state, so scrolling does not re-render the
 * popup, and the cap survives close — otherwise the menu would snap to full
 * height mid-animation.
 *
 * @internal
 */
export function useMenuCap({
  menuRef,
  frameRef,
  popupRef,
  isMenuShown,
  opensUpward,
}: {
  menuRef: RefObject<HTMLElement | null>;
  frameRef: RefObject<HTMLElement | null>;
  popupRef: RefObject<HTMLElement | null>;
  isMenuShown: boolean;
  opensUpward: boolean;
}) {
  useLayoutEffect(() => {
    const menu = menuRef.current;
    const frame = frameRef.current;
    const popup = popupRef.current;
    if (!isMenuShown || !menu || !frame || !popup) return;

    const measure = () => {
      const room = viewportRoom(menu);
      const { top, bottom } = frame.getBoundingClientRect();
      const chrome = frame.offsetHeight - popup.offsetHeight;
      const cap =
        (opensUpward ? bottom - room.top : room.bottom - top) - chrome;
      popup.style.maxBlockSize = `${String(Math.max(0, cap))}px`;
    };

    measure();
    return observeViewport(measure);
  }, [menuRef, frameRef, popupRef, isMenuShown, opensUpward]);
}
