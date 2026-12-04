import { useState } from "react";

/**
 * The element of a ref, as state: `null` until it mounts. For an element that
 * its component renders for its whole life.
 *
 * A `useState` setter as the ref is not enough. React also detaches a ref when
 * a `Suspense` boundary above hides the component. The setter then renders the
 * hidden component again with no element, which shows it, and the ref then sets
 * the element again. Where the element changes a context, that can suspend the
 * boundary once more, without end.
 *
 * @internal
 */
export function useElement<T extends Element>() {
  const [element, setElement] = useState<T | null>(null);
  const ref = (next: T | null) => {
    if (next !== null) setElement(next);
  };
  return [element, ref] as const;
}
