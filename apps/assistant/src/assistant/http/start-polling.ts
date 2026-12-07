/**
 * Reads again and again: after each answer, `then` says how long to wait
 * before the next read, or null to stop. It never waits while the page is
 * hidden, and reads at once when the page shows again, unless a read is
 * under way. Returns the function that stops it.
 */
export function startPolling<T>({
  read,
  then,
  firstDelayMs,
  onHidden,
  onVisible,
}: {
  read: (signal: AbortSignal) => Promise<T>;
  then: (answer: T) => number | null;
  firstDelayMs: number;
  onHidden?: () => void;
  onVisible?: () => void;
}): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let polling = false;

  async function poll() {
    polling = true;
    const answer = await read(signal);
    polling = false;
    if (signal.aborted) return;
    const delayMs = then(answer);
    if (delayMs !== null) pollAfter(delayMs);
  }

  function pollAfter(delayMs: number) {
    clearTimeout(timer);
    if (document.visibilityState === "hidden") return;
    timer = setTimeout(() => {
      void poll();
    }, delayMs);
  }

  function onVisibilityChange() {
    if (document.visibilityState === "hidden") {
      onHidden?.();
      clearTimeout(timer);
      return;
    }
    onVisible?.();
    if (!polling) pollAfter(0);
  }

  pollAfter(firstDelayMs);
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    clearTimeout(timer);
    controller.abort();
  };
}
