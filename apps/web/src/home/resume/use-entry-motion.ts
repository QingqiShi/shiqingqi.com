import { useFlowChange } from "@tuja/ui/hooks/use-flow-change";
import { useLayoutEffect, useRef } from "react";

/** The least room above an open entry, for the page's controls, and below it. */
const ABOVE = 104;
const BELOW = 24;

function topInPage(element: HTMLElement) {
  let top = 0;
  for (
    let box: Element | null = element;
    box instanceof HTMLElement;
    box = box.offsetParent
  ) {
    top += box.offsetTop;
  }
  return top;
}

/**
 * Returns a function that runs `update`, which opens one entry and closes the
 * one before it. The pressed row stays where it is on the screen, and moves only
 * as far as it must so that all of the open entry shows.
 */
export function useEntryMotion(openId: string | undefined) {
  const pressedRef = useRef<{ entry: HTMLElement; top: number }>(undefined);
  // Before `change` below, so that it also plays what the page scrolls here.
  useLayoutEffect(() => {
    const pressed = pressedRef.current;
    pressedRef.current = undefined;
    const screen = pressed?.entry.closest<HTMLElement>("[data-snap]");
    if (!pressed || !screen) return;
    const { entry, top } = pressed;
    const lowest = innerHeight - BELOW - entry.offsetHeight;
    const shownAt =
      openId === undefined ? top : Math.max(Math.min(top, lowest), ABOVE);
    const first = topInPage(screen);
    const last = Math.max(first, first + screen.offsetHeight - innerHeight);
    scrollTo({
      top: Math.min(Math.max(topInPage(entry) - shownAt, first), last),
      behavior: "instant",
    });
  }, [openId]);
  const change = useFlowChange();
  return (entry: HTMLElement, update: () => void) => {
    pressedRef.current = { entry, top: entry.getBoundingClientRect().top };
    change(update);
  };
}
