/**
 * Returns `element` while it is in the document. Otherwise returns the
 * element that replaced it when a list rendered its rows again: the one with
 * the same `id`, or the link in `root` with the same `href`, or `null` when
 * there is none. Use it to give focus back to the element that opened a sheet
 * or a column.
 */
export function findTwinElement(
  element: HTMLElement,
  root: ParentNode = element.ownerDocument,
): HTMLElement | null {
  if (element.isConnected) return element;
  const byId = element.id
    ? element.ownerDocument.getElementById(element.id)
    : null;
  if (byId !== null) return byId;
  const href = element.getAttribute("href");
  if (href === null) return null;
  return (
    [...root.querySelectorAll<HTMLElement>("a[href]")].find(
      (anchor) => anchor.getAttribute("href") === href,
    ) ?? null
  );
}
