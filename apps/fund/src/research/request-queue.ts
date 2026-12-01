/**
 * A queue that starts each task at least `gapMs` after the task before it
 * started, in the order of the calls, also when they come at the same time.
 */
export function requestQueue(
  gapMs: number,
): <T>(task: () => Promise<T>) => Promise<T> {
  let nextStart = 0;
  return async (task) => {
    const now = Date.now();
    const start = Math.max(now, nextStart);
    nextStart = start + gapMs;
    if (start > now) {
      await new Promise((resolve) => setTimeout(resolve, start - now));
    }
    return task();
  };
}
