import { placeFixedBox, type BoxOffset } from "../surfaces/place-fixed-box.ts";
import { menuAnchorTokens } from "./menu-anchor.stylex.ts";

const name = (variable: string) => variable.slice(4, -1);

// A browser without `checkVisibility` counts the target as visible.
function isHidden(element: Element) {
  return (
    typeof element.checkVisibility === "function" &&
    !element.checkVisibility({ visibilityProperty: true })
  );
}

/**
 * Puts the menu's anchor on the inline-start top corner of `target`, and
 * passes the target's size to it through `menuAnchorTokens`, so the menu's
 * logical insets reach the target's other edges in either text direction. The
 * anchor stays 0×0, because Safari on iOS samples a fixed box as wide as a bar
 * for the colour of its chrome. When the target has no box, such as a trigger
 * in a copy of a header that the shell hides, the menu hides too.
 *
 * @internal
 */
export function placeMenuAnchor(
  anchor: HTMLElement,
  target: Element,
  applied: BoxOffset | null,
) {
  if (isHidden(target)) {
    anchor.style.display = "none";
    return applied;
  }
  anchor.style.display = "";
  const rect = target.getBoundingClientRect();
  const isRtl = getComputedStyle(anchor).direction === "rtl";
  const left = isRtl ? rect.right : rect.left;
  anchor.style.setProperty(
    name(menuAnchorTokens.inlineSize),
    `${String(rect.width)}px`,
  );
  anchor.style.setProperty(
    name(menuAnchorTokens.blockSize),
    `${String(rect.height)}px`,
  );
  return placeFixedBox(
    anchor,
    { top: rect.top, left, right: left, bottom: rect.top },
    0,
    applied,
  );
}
