/** The nearest ancestor of `element` that scrolls vertically, or null. */
export function scrollerOf(element: Element | null): Element | null {
  let box = element?.parentElement ?? null;
  while (box !== null && !/auto|scroll/.test(getComputedStyle(box).overflowY)) {
    box = box.parentElement;
  }
  return box;
}
