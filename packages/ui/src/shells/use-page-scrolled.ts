import { use, useEffect, useState } from "react";
import { BlurPlaneContext } from "../surfaces/blur-plane-provider.tsx";

/**
 * Tracks whether the content of the shell has scrolled past the top of the
 * viewport, so the chrome floating over it knows when to blur the page around
 * itself. The peer of `useScrollMask` for the one scroll region that has no
 * element to observe: the page scrolls through the window, so the listener sits
 * on the window.
 *
 * It measures the Blur plane, which sits at the top of the content, and not
 * `window.scrollY`, because a page can have a space above its shell. The
 * homepage of `apps/web` opens scrolled past such a space.
 *
 * Only the top edge. A page ends at its footer, in flow at the bottom of the
 * document, and nothing floats over it there.
 *
 * Move it to a shared place once a second shell floats its chrome.
 *
 * @internal
 */
export function usePageScrolled() {
  const contentTop = use(BlurPlaneContext)?.node;
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    if (!contentTop) return;
    const update = () => {
      setIsScrolled(Math.round(contentTop.getBoundingClientRect().top) < 0);
    };

    // Read once on mount: a reload or a back navigation restores the scroll
    // position before the effect runs, and the blur has to match it.
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
    };
  }, [contentTop]);

  return { isScrolled };
}
