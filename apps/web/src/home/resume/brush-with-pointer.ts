import type { Comb } from "./create-comb.ts";

/** In CSS pixels a millisecond. A pointer as fast as this plucks the hardest. */
const FAST = 2.5;

/** A mouse that moves over the list bends the marks at its height. */
export function brushWithPointer(root: HTMLElement, comb: Comb) {
  const abort = new AbortController();
  const { signal } = abort;
  let last: { y: number; at: number } | undefined;
  root.addEventListener(
    "pointermove",
    ({ clientY: y, timeStamp: at, pointerType }) => {
      if (pointerType !== "mouse") return;
      if (last && at > last.at && y !== last.y && at - last.at < 100) {
        const speed = (y - last.y) / (at - last.at) / FAST;
        const strength = Math.min(1, 0.18 + Math.abs(speed));
        comb.brush(last.y, y, Math.sign(speed) * strength);
      }
      last = { y, at };
    },
    { signal },
  );
  root.addEventListener(
    "pointerleave",
    () => {
      last = undefined;
    },
    { signal },
  );
  return () => {
    abort.abort();
  };
}
