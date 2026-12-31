import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";

/** The line that the ruler waits on beside the detail of an open entry. */
export function RulerPause({ isShown }: { isShown: boolean }) {
  return (
    <svg aria-hidden="true" css={[styles.pause, isShown && styles.pauseOpen]}>
      <line x1="100%" x2="100%" y2="100%" css={styles.wait} />
    </svg>
  );
}

const styles = stylex.create({
  // An open entry is taller than its time. The marks wait while you read.
  pause: {
    flexGrow: 1,
    flexBasis: 0,
    minBlockSize: 0,
    inlineSize: "100%",
    overflow: "visible",
    translate: "8.5px 0",
    opacity: 0,
  },
  // The line shows when the entries below have moved out of its way.
  pauseOpen: {
    opacity: 1,
    transitionProperty: "opacity",
    transitionDuration: "250ms",
    transitionDelay: "300ms",
  },
  wait: {
    stroke: color.borderStrong,
    strokeWidth: 1.5,
  },
});
