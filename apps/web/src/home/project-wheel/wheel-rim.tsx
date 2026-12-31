import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import type { RefObject } from "react";
import { wheelTokens } from "./project-wheel.stylex.ts";

const TICKS_PER_SLOT = 12;
/** Ticks on each side of an icon that give way to it. */
const CLEARING = 2;
const SIZE = 1000;
const RADIUS = SIZE / 2;

/**
 * The light on the marks, which comes from above. The marks leave room for the
 * two arrows, this many degrees to each side of the top, which do not turn.
 */
function lightWithGaps(degrees: number) {
  // The long mark at an arrow and its two neighbours, and none of the next ones.
  const gap = `calc(${wheelTokens.radius} * ${(((degrees / TICKS_PER_SLOT) * 2 * 1.5 * Math.PI) / 180).toFixed(4)})`;
  const angle = (degrees * Math.PI) / 180;
  const up = `calc(50% - ${wheelTokens.radius} * ${Math.cos(angle).toFixed(4)})`;
  const gaps = [-1, 1].map((side) => {
    const across = `calc(50% + ${wheelTokens.radius} * ${(side * Math.sin(angle)).toFixed(4)})`;
    return `radial-gradient(circle at ${across} ${up}, transparent calc(${gap} - 1px), black ${gap})`;
  });
  return [
    "linear-gradient(black 4%, rgb(0 0 0 / 0.42) 38%, rgb(0 0 0 / 0.2) 100%)",
    ...gaps,
  ].join(", ");
}

interface WheelRimProps {
  ref: RefObject<SVGSVGElement | null>;
  slots: number;
}

/** The marks on the edge of the wheel, which show how fast it turns between two icons. */
export function WheelRim({ ref, slots }: WheelRimProps) {
  const total = slots * TICKS_PER_SLOT;
  const ticks = Array.from({ length: total }, (_, tick) => {
    const fromIcon = Math.min(
      tick % TICKS_PER_SLOT,
      TICKS_PER_SLOT - (tick % TICKS_PER_SLOT),
    );
    return { angle: (tick * 360) / total, fromIcon };
  }).filter(({ fromIcon }) => fromIcon > CLEARING);
  return (
    <div
      aria-hidden="true"
      css={[styles.light, styles.mask(lightWithGaps(180 / slots))]}
    >
      <svg
        ref={ref}
        viewBox={[-RADIUS, -RADIUS, SIZE, SIZE].join(" ")}
        css={styles.rim}
      >
        {ticks.map(({ angle, fromIcon }) => (
          <line
            key={angle}
            y1={-RADIUS - (fromIcon === TICKS_PER_SLOT / 2 ? 14 : 8)}
            y2={-RADIUS + (fromIcon === TICKS_PER_SLOT / 2 ? 14 : 8)}
            transform={`rotate(${angle.toFixed(3)})`}
            css={styles.tick}
          />
        ))}
      </svg>
    </div>
  );
}

const styles = stylex.create({
  // The light of the first screen falls on the wheel from above. It stays
  // where it is while the marks turn through it.
  light: {
    position: "absolute",
    inset: "-24px",
    padding: "24px",
    pointerEvents: "none",
    maskComposite: "intersect",
  },
  mask: (image: string) => ({ maskImage: image }),
  rim: {
    display: "block",
    inlineSize: "100%",
    blockSize: "100%",
    overflow: "visible",
    willChange: "transform",
  },
  tick: {
    stroke: color.foreground,
    strokeWidth: 1.5,
    vectorEffect: "non-scaling-stroke",
  },
});
