import type { KeyboardEvent } from "react";
import { getTabbableElements } from "../focus/get-tabbable-elements.ts";

/**
 * Makes Tab move through an open menu as if the menu sat right after its
 * trigger. The popup is portalled to the end of the document, so in the
 * browser's own order Tab would skip it from the trigger and leave the page
 * from its last control. The handler is for the `onKeyDown` of the container,
 * which React reaches through the portal. It returns true when it used the
 * key.
 *
 * @internal
 */
export function moveMenuTab(
  event: KeyboardEvent,
  trigger: HTMLElement | null,
  popup: HTMLElement | null,
) {
  if (event.key !== "Tab" || !trigger || !popup) return false;
  const { target } = event;
  if (!(target instanceof HTMLElement)) return false;
  const stops = getTabbableElements(popup);

  if (target === trigger) {
    const first = stops.at(0);
    if (event.shiftKey || first === undefined) return false;
    event.preventDefault();
    first.focus({ preventScroll: true });
    return true;
  }
  if (!popup.contains(target)) return false;

  const index = stops.indexOf(target);
  if (event.shiftKey) {
    if (index > 0) return false;
    event.preventDefault();
    trigger.focus({ preventScroll: true });
    return true;
  }
  if (index !== -1 && index < stops.length - 1) return false;
  const page = getTabbableElements(document.body).filter(
    (stop) => !popup.contains(stop),
  );
  const at = page.indexOf(trigger);
  const next = at === -1 ? undefined : page.at(at + 1);
  if (next === undefined) return false;
  event.preventDefault();
  next.focus();
  return true;
}
