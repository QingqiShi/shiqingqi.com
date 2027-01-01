/** A page that has not scrolled for this long has come to rest. */
const REST_MS = 90;

/**
 * Calls `land` when the page comes to rest on `screen`, and `leave` when the
 * screen is gone from sight. A screen that only scrolls past never lands.
 */
export function onLanding(
  screen: HTMLElement,
  { land, leave }: { land: () => void; leave: () => void },
) {
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const { top, bottom } = screen.getBoundingClientRect();
      const middle = innerHeight / 2;
      if (top < middle && bottom > middle) land();
    }, REST_MS);
  };
  addEventListener("scroll", wait, { signal: abort.signal, passive: true });
  // The screen beside this one ends where it begins, and an observer counts a
  // shared edge as in sight.
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) leave();
    },
    { rootMargin: "-8px 0px" },
  );
  observer.observe(screen);
  wait();
  return () => {
    clearTimeout(timer);
    abort.abort();
    observer.disconnect();
  };
}
