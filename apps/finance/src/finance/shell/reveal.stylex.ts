import * as stylex from "@stylexjs/stylex";
import {
  duration,
  easing,
  motionKeyframes,
} from "@tuja/ui/primitives/motion.stylex";

/** The fade-in for content that replaces its skeleton. */
export const reveal = stylex.create({
  fadeIn: {
    animationName: motionKeyframes.fadeIn,
    animationDuration: duration._300,
    animationTimingFunction: easing.easeOut,
  },
});
