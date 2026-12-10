interface ObserveChildrenOptions {
  /**
   * Also watches the container's own box, for a measurement that reads it as
   * well as its children.
   */
  includeContainer?: boolean;
}

/**
 * Calls `onChange` when a measurement of the container's children could
 * change, and returns the cleanup. That is when a child resizes and when the
 * child list changes, because an element that is swapped for another or
 * removed reports no resize. The observed set follows the list.
 *
 * An observer can be absent in some environments (jsdom has no
 * `ResizeObserver`), hence the guards: there nothing is ever measured.
 *
 * @internal
 */
export function observeChildren(
  container: Element,
  onChange: () => void,
  options?: ObserveChildrenOptions,
) {
  const resizeObserver =
    typeof ResizeObserver === "undefined"
      ? undefined
      : new ResizeObserver(onChange);
  if (options?.includeContainer === true) resizeObserver?.observe(container);
  for (const child of container.children) resizeObserver?.observe(child);

  const mutationObserver =
    typeof MutationObserver === "undefined"
      ? undefined
      : new MutationObserver((mutations) => {
          for (const mutation of mutations) {
            for (const node of mutation.addedNodes) {
              if (node instanceof Element) resizeObserver?.observe(node);
            }
            for (const node of mutation.removedNodes) {
              if (node instanceof Element) resizeObserver?.unobserve(node);
            }
          }
          onChange();
        });
  mutationObserver?.observe(container, { childList: true });

  return () => {
    resizeObserver?.disconnect();
    mutationObserver?.disconnect();
  };
}
