import { useEffect, useRef } from "react";

/**
 * Keeps the focus in the list when the row that has it goes, or when the
 * sheet closes and its row is gone or is another element: it goes to the row
 * of that key, else to the next one of the list as it was, else to the one
 * before, else to the heading.
 */
export function useRowFocus({
  isOpen,
  pickedKey,
  keys,
}: {
  isOpen: boolean;
  pickedKey: string | null;
  /** The keys of all rows, in order. */
  keys: readonly string[];
}) {
  const headingRef = useRef<HTMLSpanElement>(null);
  const rowsRef = useRef(new Map<string, HTMLElement>());
  const lostRef = useRef<{ key: string; element: HTMLElement | null } | null>(
    null,
  );
  const orderRef = useRef(keys);
  const wasOpenRef = useRef(isOpen);

  useEffect(() => {
    const rows = rowsRef.current;
    const before = orderRef.current;
    const hasClosed = wasOpenRef.current && !isOpen;
    wasOpenRef.current = isOpen;
    if (hasClosed && pickedKey !== null) {
      const row = rows.get(pickedKey);
      if (row === undefined || document.activeElement !== row) {
        lostRef.current = { key: pickedKey, element: null };
      }
    }
    const lost = lostRef.current;
    if (!isOpen && lost !== null) {
      lostRef.current = null;
      const at = before.indexOf(lost.key);
      const others = [
        ...before.slice(at + 1),
        ...before.slice(0, Math.max(at, 0)).reverse(),
      ];
      for (const key of [lost.key, ...others]) {
        const row = rows.get(key);
        row?.focus({ preventScroll: true });
        if (row !== undefined && document.activeElement === row) return;
      }
      headingRef.current?.focus({ preventScroll: true });
    }
  });
  // The order before a row went stays until the focus has used it.
  useEffect(() => {
    if (!isOpen || pickedKey === null || keys.includes(pickedKey)) {
      orderRef.current = keys;
    }
  });

  const rowRef = (key: string) => (element: HTMLElement | null) => {
    const rows = rowsRef.current;
    if (element === null) {
      const gone = rows.get(key);
      rows.delete(key);
      if (gone !== undefined && document.activeElement === gone) {
        lostRef.current = { key, element: gone };
      }
      return;
    }
    rows.set(key, element);
    if (lostRef.current?.element === element) lostRef.current = null;
  };
  return {
    headingRef,
    rowRef,
    rowOf: (key: string) => rowsRef.current.get(key) ?? null,
  };
}
