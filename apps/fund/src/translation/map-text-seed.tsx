"use client";

import { createContext, use, type ReactNode } from "react";

interface MapTexts {
  /** The view whose map it is. */
  view: string;
  texts: ReadonlySet<string>;
  translations: Readonly<Record<string, string>>;
}

const MapTextsContext = createContext<MapTexts | null>(null);

/**
 * Says which texts in its children are parts of a view's map, and gives the
 * translations that the server already had, from `loadMapTextSeed`. Those
 * texts are translated with the whole map in sight, because a label of a few
 * words often has another meaning on its own.
 */
export function MapTextSeed({
  view,
  texts,
  translations,
  children,
}: {
  view: string;
  texts: readonly string[];
  translations: Readonly<Record<string, string>>;
  children: ReactNode;
}) {
  const value = { view, texts: new Set(texts), translations };
  return <MapTextsContext value={value}>{children}</MapTextsContext>;
}

export function useMapTexts() {
  return use(MapTextsContext);
}
