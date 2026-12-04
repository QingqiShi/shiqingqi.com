import { createContext } from "react";

/**
 * The `SheetBoundary` that each `Sheet` and each menu inside it opens in, or
 * `undefined` outside one. `null` while the boundary mounts.
 *
 * @internal
 */
export const SheetBoundaryContext = createContext<
  HTMLElement | null | undefined
>(undefined);
