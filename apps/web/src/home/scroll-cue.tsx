"use client";

import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { pink } from "@tuja/ui/palette/pink.stylex";
import { purple } from "@tuja/ui/palette/purple.stylex";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { getScrollBehavior } from "@tuja/ui/utils/get-scroll-behavior";
import { useId } from "react";

const STEM = "M12 2V58";
const LOW = "@media (max-height: 640px)";
const HEAD = "M3 49L12 58L21 49";

/** An arrow at the foot of the first screen that light keeps running down. */
export function ScrollCue({ to, label }: { to: string; label: string }) {
  const gradientId = useId();
  return (
    <a
      href={`#${to}`}
      aria-label={label}
      css={[a11y.focusRing, styles.link]}
      onClick={(event) => {
        const target = document.getElementById(to);
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: getScrollBehavior() });
      }}
    >
      <svg viewBox="0 0 24 60" aria-hidden="true" css={styles.arrow}>
        <linearGradient
          id={gradientId}
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="0"
          x2="0"
          y2="60"
        >
          <stop css={styles.from} />
          <stop offset="1" css={styles.to} />
        </linearGradient>
        <g css={styles.still}>
          <path d={STEM} />
          <path d={HEAD} />
        </g>
        <g stroke={`url(#${gradientId})`}>
          <path d={STEM} pathLength={1} css={[styles.light, styles.stem]} />
          <path d={HEAD} pathLength={1} css={[styles.light, styles.head]} />
        </g>
      </svg>
    </a>
  );
}

const runDown = stylex.keyframes({
  "0%": { strokeDashoffset: 1 },
  "32%": { strokeDashoffset: 0 },
  "58%": { strokeDashoffset: 0 },
  "90%, 100%": { strokeDashoffset: -1 },
});

const reachTip = stylex.keyframes({
  "0%, 28%": { opacity: 0, translate: "0 -6px" },
  "40%": { opacity: 1, translate: "0 0" },
  "76%": { opacity: 1, translate: "0 0" },
  "92%, 100%": { opacity: 0, translate: "0 4px" },
});

const styles = stylex.create({
  link: {
    display: "grid",
    placeItems: "center",
    // The stem stands on the left edge of the words above it.
    marginInlineStart: "-0.75rem",
    inlineSize: "3rem",
    blockSize: { default: "5rem", [LOW]: "3rem" },
  },
  arrow: {
    blockSize: { default: "3.75rem", [LOW]: "2.5rem" },
    inlineSize: { default: "1.5rem", [LOW]: "1rem" },
    overflow: "visible",
    fill: "none",
    strokeWidth: 3,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  },
  from: { stopColor: pink._50 },
  to: { stopColor: purple._50 },
  still: {
    stroke: color.foreground,
    opacity: 0.4,
  },
  light: {
    animationDuration: "2.4s",
    animationTimingFunction: "cubic-bezier(0.5, 0, 0.2, 1)",
    animationIterationCount: "infinite",
  },
  stem: {
    strokeDasharray: 1,
    animationName: {
      default: runDown,
      [motionConstants.REDUCED_MOTION]: "none",
    },
  },
  head: {
    animationName: {
      default: reachTip,
      [motionConstants.REDUCED_MOTION]: "none",
    },
  },
});
