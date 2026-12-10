import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => {
    window.removeEventListener("resize", onChange);
  };
}

function getSnapshot() {
  return window.innerHeight;
}

function getServerSnapshot() {
  return 0;
}

/**
 * Returns the current viewport height, updating on window resize.
 *
 * Uses `useSyncExternalStore`, as `use-media-query.ts` does, so that the
 * subscribe function stays the same and React reads the value without tearing
 * during concurrent renders.
 */
export function useViewportHeight() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
