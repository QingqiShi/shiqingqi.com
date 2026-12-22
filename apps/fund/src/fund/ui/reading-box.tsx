"use client";

import * as stylex from "@stylexjs/stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import type { ReactNode, Ref } from "react";
import { linePlot } from "./line-plot.stylex.ts";
import { useLineReading } from "./use-line-reading.ts";

const styles = stylex.create({
  box: {
    touchAction: "pan-y",
    userSelect: "none",
    cursor: "crosshair",
  },
  opens: { cursor: "pointer" },
});

/**
 * The box that a line is drawn in and read in: a slider over the points of
 * the line, which the user moves as `useLineReading` says. It draws nothing
 * until it knows its width, which the caller measures through `ref`.
 */
export function ReadingBox({
  ref,
  width,
  height,
  title,
  value,
  runsToEdges,
  xs,
  active,
  onActive,
  onTap,
  children,
}: {
  ref: Ref<HTMLDivElement>;
  /** Zero until it is measured. */
  width: number;
  height: number;
  /** What the line is, for assistive technology. */
  title: string;
  /** The point that the user reads, or else the last one, in words. */
  value: string;
  /** The box may touch the edges of the screen, where a ring around it would be cut. */
  runsToEdges: boolean;
  /** What stands in the drawing, in SVG. */
  children: ReactNode;
} & Parameters<typeof useLineReading>[0]) {
  const reading = useLineReading({ xs, active, onActive, onTap });
  const last = xs.length - 1;
  return (
    <div
      ref={ref}
      tabIndex={0}
      role="slider"
      aria-label={title}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={active ?? last}
      aria-valuetext={value}
      css={[
        corner.radius_2,
        runsToEdges ? a11y.focusRingInset : a11y.focusRing,
        styles.box,
        onTap !== undefined && styles.opens,
      ]}
      {...reading}
    >
      <svg
        aria-hidden
        width={width}
        height={height}
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        css={linePlot.svg}
      >
        {width === 0 ? null : children}
      </svg>
    </div>
  );
}
