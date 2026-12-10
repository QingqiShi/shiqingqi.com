import type { StyleProp } from "@tuja/ui/types";
import { useLayoutEffect, useRef, useState } from "react";

/**
 * A line of SVG text centred on x, squeezed to `maxWidth` when it is wider,
 * so that a long name never runs into the name next to it.
 */
export function FitText({
  x,
  y,
  maxWidth,
  css,
  children,
}: {
  x: number;
  y: number;
  maxWidth: number;
  css?: StyleProp;
  children: string;
}) {
  const ref = useRef<SVGTextElement>(null);
  const [tooWide, setTooWide] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const measure = () => {
      const squeezed = element.getAttribute("textLength");
      element.removeAttribute("textLength");
      const width = element.getComputedTextLength();
      if (squeezed !== null) element.setAttribute("textLength", squeezed);
      setTooWide(width > maxWidth);
    };
    measure();
    let live = true;
    void document.fonts.ready.then(() => {
      if (live) measure();
    });
    return () => {
      live = false;
    };
  }, [children, maxWidth]);
  return (
    <text
      ref={ref}
      x={x}
      y={y}
      textAnchor="middle"
      textLength={tooWide ? maxWidth : undefined}
      lengthAdjust={tooWide ? "spacingAndGlyphs" : undefined}
      css={css}
    >
      {children}
    </text>
  );
}
