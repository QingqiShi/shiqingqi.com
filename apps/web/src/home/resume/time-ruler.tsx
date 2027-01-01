import * as stylex from "@stylexjs/stylex";
import { breakpoints, pointer } from "@tuja/ui/breakpoints.stylex";
import { color } from "@tuja/ui/color.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { border } from "@tuja/ui/tokens.stylex";
import type { Ref } from "react";
import { timelineTokens } from "./resume.stylex.ts";

const MONTHS_PER_TICK = 3;

interface TimeRulerProps {
  /** The first month of the piece, as a `monthIndex`. */
  from: number;
  /** The end of the piece. The newest month is at the top. */
  to: number;
  /** What the light uncovers as time passes. Without it, the piece stays dim. */
  litRef?: Ref<HTMLDivElement>;
  isStrong?: boolean;
  /** The light of now stands at the top, where it would cover a year. */
  endsNow?: boolean;
  /** The end of what the piece stands for, drawn as a line beside the marks. */
  spanTo?: number;
}

/** A piece of a ruler with a mark for each quarter and a long one for each year. */
export function TimeRuler({
  from,
  to,
  litRef,
  isStrong,
  endsNow,
  spanTo,
}: TimeRulerProps) {
  const months = Array.from(
    { length: Math.ceil(to) - from },
    (_, index) => from + index,
  ).filter((month) => month % MONTHS_PER_TICK === 0 && month <= to);
  const marks = (
    <svg
      viewBox={`0 0 1 ${String(to - from)}`}
      preserveAspectRatio="none"
      css={styles.marks}
    >
      {months.map((month) => (
        <line
          key={month}
          data-month={month}
          x1={month % 12 === 0 ? 0 : 0.5}
          x2={1}
          y1={to - month}
          y2={to - month}
          css={styles.mark}
        />
      ))}
    </svg>
  );
  return (
    <div aria-hidden="true" css={[styles.ruler, styles.length(to - from)]}>
      <div css={styles.dim}>{marks}</div>
      {litRef && (
        <div ref={litRef} css={[styles.lit, isStrong && styles.strong]}>
          {marks}
          {spanTo !== undefined && (
            <div
              css={[styles.span, styles.spanFrom(Math.max(0, to - spanTo))]}
            />
          )}
          {months
            .filter(
              (month) =>
                month % 12 === 0 && (!endsNow || to - month >= MONTHS_PER_TICK),
            )
            .map((month) => (
              <span
                key={month}
                css={[
                  typeRole.caption,
                  typeModifier.numeric,
                  styles.year,
                  styles.at(to - month),
                ]}
              >
                {month / 12}
              </span>
            ))}
        </div>
      )}
    </div>
  );
}

const styles = stylex.create({
  ruler: {
    position: "relative",
    inlineSize: "100%",
  },
  length: (months: number) => ({
    blockSize: `calc(${timelineTokens.month} * ${String(months)})`,
  }),
  dim: {
    position: "absolute",
    inset: 0,
    opacity: 0.16,
  },
  lit: {
    position: "absolute",
    inset: 0,
    opacity: {
      default: 0.6,
      [pointer.canHover]: {
        default: 0.6,
        [stylex.when.ancestor(":hover")]: 1,
      },
    },
    transitionProperty: "opacity",
    transitionDuration: "200ms",
  },
  strong: {
    opacity: 1,
  },
  marks: {
    position: "absolute",
    insetBlock: 0,
    insetInlineEnd: 0,
    display: "block",
    inlineSize: { default: "14px", [breakpoints.md]: "20px" },
    blockSize: "100%",
    overflow: "visible",
  },
  mark: {
    stroke: color.foreground,
    strokeWidth: 1.5,
    vectorEffect: "non-scaling-stroke",
  },
  // A gap at each end, so that one span does not run into the next.
  span: {
    position: "absolute",
    insetBlockEnd: "2px",
    insetInlineEnd: "-10px",
    inlineSize: "3px",
    borderRadius: border.radius_round,
    cornerShape: "round",
    backgroundColor: color.foreground,
  },
  spanFrom: (months: number) => ({
    insetBlockStart: `calc(${timelineTokens.month} * ${String(months)} + 2px)`,
  }),
  year: {
    position: "absolute",
    insetInlineStart: 0,
    translate: "0 -50%",
    color: color.foreground,
  },
  at: (months: number) => ({
    insetBlockStart: `calc(${timelineTokens.month} * ${String(months)})`,
  }),
});
