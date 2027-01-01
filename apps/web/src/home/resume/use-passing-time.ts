import { prefersReducedMotion } from "@tuja/ui/motion/prefers-reduced-motion";
import { useEffect, useEffectEvent, useRef, type RefObject } from "react";
import { brushWithPointer } from "./brush-with-pointer.ts";
import { createComb } from "./create-comb.ts";
import {
  runPassingTime,
  type Span,
  type SpanElements,
} from "./run-passing-time.ts";

interface Refs {
  root: RefObject<HTMLElement | null>;
  light: RefObject<HTMLElement | null>;
  trail: RefObject<HTMLElement | null>;
  lit: RefObject<SpanElements>;
  names: RefObject<SpanElements>;
  durations: RefObject<SpanElements>;
}

/**
 * Lets the ruler move: the run of the light when it comes on the screen, and
 * the marks that bend under the pointer or when a span opens.
 */
export function usePassingTime(
  { root, light, trail, lit, names, durations }: Refs,
  spans: Record<string, Span>,
  format: (months: number) => string,
) {
  const openSpanRef = useRef<(id: string) => void>(undefined);
  const start = useEffectEvent(() => {
    if (!root.current || !light.current || !trail.current) return;
    if (prefersReducedMotion()) return;
    const comb = createComb(root.current);
    const stopBrush = brushWithPointer(root.current, comb);
    const finishRun = runPassingTime({
      root: root.current,
      light: light.current,
      trail: trail.current,
      comb,
      spans,
      lit: lit.current,
      names: names.current,
      durations: durations.current,
      format,
    });
    openSpanRef.current = (id) => {
      finishRun();
      comb.sweep(spans[id].from, spans[id].until, 0.22, -0.6);
    };
    return () => {
      finishRun();
      stopBrush();
      comb.stop();
    };
  });
  useEffect(() => start(), []);

  return {
    openSpan: (id: string) => {
      openSpanRef.current?.(id);
    },
  };
}
