/**
 * A queue that starts tasks in the order of the calls, at least `gapMs`
 * apart, even when the calls arrive at the same time.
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
