/**
 * One text that waits for its next words, or that turns into them. The
 * component that shows the text owns the run and each time in it, so that the
 * page always comes to rest, also when nothing draws the run. Times are in
 * seconds, as `spectrumNow` gives them.
 *
 * @internal
 */
export interface SpectrumRun {
  /** The registered element of the next words, once they are there. */
  to: Element | null;
  /** When the text began to wait, or `null` when it did not wait. */
  waitsFrom: number | null;
  /** When the wait ended. */
  waitsUntil: number | null;
  /** When the text began to turn into the next words. */
  startsAt: number | null;
  /** The seconds that the change takes from the first word to the last. */
  sweep: number;
  /** Called in the first frame that can draw both texts. It starts the change. */
  onReady: () => void;
}

/** @internal */
export const spectrumNow = () => performance.now() / 1000;

const runs = new Map<Element, SpectrumRun>();
let wake: (() => void) | null = null;

/**
 * The run of each text, by the registered element of the words that leave.
 *
 * @internal
 */
export const spectrumRuns = {
  get: (element: Element) => runs.get(element),
  set(element: Element, run: SpectrumRun) {
    runs.set(element, run);
    wake?.();
  },
  delete(element: Element) {
    if (runs.delete(element)) wake?.();
  },
  /** Whether an effect draws the runs. */
  isDrawn: () => wake !== null,
  /** Calls `listener` when a run begins or ends. Returns a function that stops it. */
  onChange(listener: () => void) {
    wake = listener;
    return () => {
      if (wake === listener) wake = null;
    };
  },
};
