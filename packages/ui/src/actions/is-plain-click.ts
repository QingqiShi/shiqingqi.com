/**
 * Whether a click is a plain click: the primary button, with no modifier key
 * held. The browser handles any other click itself, for example by opening
 * the link in a new tab or window.
 */
export function isPlainClick(
  event: Pick<
    MouseEvent,
    "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey"
  >,
) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
