/**
 * The `delta` of each frame of the effect layer's loop. When the previous
 * frame called `follow`, the delta is the seconds since that frame, capped at
 * `maxDelta`. Any other frame, such as the first one after the loop was idle,
 * gets 0, as the first frame of all does. An effect that starts to move then
 * takes its first step, and does not jump by the idle time.
 *
 * @internal
 */
export function createFrameClock(maxDelta: number) {
  let last: number | null = null;
  return {
    /** Starts the frame at `now`, in milliseconds, and returns its delta. */
    start(now: number) {
      const delta = last === null ? 0 : Math.min((now - last) / 1000, maxDelta);
      last = null;
      return delta;
    },
    /** Marks the frame at `now` as followed by a frame, which will measure its delta from `now`. */
    follow(now: number) {
      last = now;
    },
  };
}
