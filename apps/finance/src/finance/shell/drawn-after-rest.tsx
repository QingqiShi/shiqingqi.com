"use client";

import { useDeferredValue, type ReactNode } from "react";
import { reveal } from "./reveal.stylex.ts";

interface DrawnAfterRestProps {
  /** Changes when the content is for something else, so the skeleton shows again. */
  contentKey?: string;
  /** Renders the content at once, with no skeleton and no fade. */
  isImmediate?: boolean;
  skeleton: ReactNode;
  children: ReactNode;
}

/**
 * Shows `skeleton` until the rest of the screen has rendered, then renders
 * `children` in a separate deferred render and fades them in.
 */
export function DrawnAfterRest({
  contentKey = "",
  isImmediate = false,
  skeleton,
  children,
}: DrawnAfterRestProps) {
  const drawnKey = useDeferredValue(contentKey, null);
  if (isImmediate) return children;
  if (drawnKey !== contentKey) return skeleton;
  return <div css={reveal.fadeIn}>{children}</div>;
}
