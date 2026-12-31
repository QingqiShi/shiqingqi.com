import * as stylex from "@stylexjs/stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";

const popKeyframes = stylex.keyframes({
  from: { scale: "0" },
  to: { scale: "1" },
});

const growKeyframes = stylex.keyframes({
  from: { scale: "1 0" },
  to: { scale: "1 1" },
});

const drawKeyframes = stylex.keyframes({
  from: { strokeDashoffset: 1 },
  to: { strokeDashoffset: 0 },
});

const rippleKeyframes = stylex.keyframes({
  from: { scale: "1", opacity: 1 },
  to: { scale: "3", opacity: 0 },
});

/**
 * The marks of the charts with a day lens. The lens writes `transform`, so an
 * entrance animates the `scale` property and the two never meet.
 */
export const lensMark = stylex.create({
  base: {
    transformBox: "fill-box",
    transformOrigin: "center",
  },
  bar: {
    transformBox: "fill-box",
    transformOrigin: "center bottom",
  },
  hidden: { opacity: 0 },
  pop: {
    animationName: {
      default: popKeyframes,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.35s",
    animationTimingFunction: "cubic-bezier(.3,1.6,.5,1)",
    animationFillMode: "backwards",
  },
  grow: {
    animationName: {
      default: growKeyframes,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.4s",
    animationTimingFunction: "cubic-bezier(.3,1.5,.5,1)",
    animationFillMode: "backwards",
  },
  draw: {
    strokeDasharray: 1,
    animationName: {
      default: drawKeyframes,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1.3s",
    animationTimingFunction: "ease-out",
    animationFillMode: "backwards",
  },
  /** A ring that spreads from today's mark. */
  ripple: {
    fill: "none",
    transformBox: "fill-box",
    transformOrigin: "center",
    vectorEffect: "non-scaling-stroke",
    opacity: { default: null, [motionConstants.REDUCED_MOTION]: 0 },
    animationName: {
      default: rippleKeyframes,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1.6s",
    animationTimingFunction: "ease-out",
    animationIterationCount: "infinite",
  },
  delay: (ms: number) => ({ animationDelay: `${String(ms)}ms` }),
});
