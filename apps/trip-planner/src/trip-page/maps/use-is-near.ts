import { useEffect, useState, type RefObject } from "react";

/** Whether the element has come within about a screen of the viewport. It stays true. */
export function useIsNear(
  ref: RefObject<Element | null>,
  isEnabled: boolean,
): boolean {
  const [isNear, setIsNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!isEnabled || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsNear(true);
          observer.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref, isEnabled]);
  return isNear;
}
