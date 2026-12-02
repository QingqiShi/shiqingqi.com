import * as stylex from "@stylexjs/stylex";
import {
  duration,
  easing,
  motionConstants,
} from "@tuja/ui/primitives/motion.stylex";
import { useEffect, useState } from "react";
import { PixelGroup } from "./pixel-group.tsx";
import { gridRects } from "./pixel-rects.ts";
import { BUBBLE_INK, BUBBLE_PAPER } from "./room-bubble.tsx";

export interface Point {
  x: number;
  y: number;
}

const FADE_MS = 1_100;

const ENVELOPE = gridRects(
  [
    "kkkkkkkkk",
    "kkpppppkk",
    "kpkpppkpk",
    "kppkpkppk",
    "kpppkpppk",
    "kpppppppk",
    "kkkkkkkkk",
  ],
  -9,
  -7,
  2,
  (cell) => (cell === "k" ? BUBBLE_INK : BUBBLE_PAPER),
);

const styles = stylex.create({
  flight: {
    shapeRendering: "crispEdges",
    transition: {
      default: `transform ${duration._800} ${easing.spring}, opacity ${duration._200} ${easing.ease}`,
      [motionConstants.REDUCED_MOTION]: "none",
    },
  },
  at: (x: number, y: number) => ({
    transform: `translate(${String(x)}px, ${String(y)}px)`,
  }),
  gone: {
    opacity: 0,
  },
});

/** A pixel envelope that flies once from a sender to an addressee, then fades. */
export function MessageFlight({ from, to }: { from: Point; to: Point }) {
  const [phase, setPhase] = useState<"start" | "moving" | "gone">("start");
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        setPhase("moving");
      });
    });
    const fade = setTimeout(() => {
      setPhase("gone");
    }, FADE_MS);
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      clearTimeout(fade);
    };
  }, []);
  const at = phase === "start" ? from : to;
  return (
    <g
      aria-hidden
      css={[
        styles.flight,
        styles.at(at.x, at.y),
        phase === "gone" && styles.gone,
      ]}
    >
      <PixelGroup rects={ENVELOPE} />
    </g>
  );
}
