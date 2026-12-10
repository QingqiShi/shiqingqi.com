import { useEffect, useEffectEvent } from "react";

/**
 * Calls `onReturn` when the user returns to the page after it was hidden or
 * lost focus, for example after changing the trip in another tab. It calls
 * once per return, and not while the browser is offline.
 */
export function useOnReturn(onReturn: () => void) {
  const returned = useEffectEvent(onReturn);

  useEffect(() => {
    let isAway = false;
    const leave = () => {
      isAway = true;
    };
    const come = () => {
      if (!isAway || document.visibilityState !== "visible") return;
      isAway = false;
      if (navigator.onLine) returned();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") leave();
      else come();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", come);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", come);
    };
  }, []);
}
