import * as stylex from "@stylexjs/stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import { PixelGroup } from "./pixel-group.tsx";
import { gridRects, type PixelRect } from "./pixel-rects.ts";

/** What a bubble holds: a tool's icon, three dots for thinking, lines of speech, or one dot for any other tool. */
export type BubbleKind =
  "think" | "code" | "data" | "search" | "msg" | "book" | "speak" | "other";

/** The bubble's own ink and paper, which stay the same in light and dark, as Buddy's do. */
export const BUBBLE_INK = "#3B2A1A";
export const BUBBLE_PAPER = "#FFF8EC";
const SHADOW = "rgba(0,0,0,.2)";
const ICON_INKS: Partial<Record<string, string>> = {
  k: BUBBLE_INK,
  G: "#2F9E4A",
  w: "#CFE2FA",
};
const ICONS: Record<
  Exclude<BubbleKind, "think" | "other">,
  readonly string[]
> = {
  search: [
    ".kkk...",
    "k...k..",
    "k.w.k..",
    "k...k..",
    ".kkk...",
    "....kk.",
    ".....kk",
  ],
  data: [".....G.", "...G.G.", "...G.G.", ".G.G.G.", ".G.G.G.", "kkkkkkk"],
  code: ["k......", ".k.....", "..k....", ".k.....", "k......"],
  msg: ["kkkkkkk", "kk...kk", "k.k.k.k", "k..k..k", "k.....k", "kkkkkkk"],
  book: [".kk.kk.", "kwwkwwk", "kwwkwwk", "kwwkwwk", "kkkkkkk"],
  speak: ["kkkkkkk", ".......", "kkkkk..", ".......", "kkk...."],
};

export const BUBBLE_WIDTH = 24;
export const BUBBLE_HEIGHT = 22;

const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
): PixelRect => ({ x, y, width, height, fill });

/** Buddy's bubble: 2-unit ink, cut corners and a soft shadow. */
function frame(w: number, h: number): PixelRect[] {
  return [
    rect(4, h, w - 6, 2, SHADOW),
    rect(w, 4, 2, h - 4, SHADOW),
    rect(4, 2, w - 8, h - 4, BUBBLE_PAPER),
    rect(2, 4, w - 4, h - 8, BUBBLE_PAPER),
    rect(4, 0, w - 8, 2, BUBBLE_INK),
    rect(4, h - 2, w - 8, 2, BUBBLE_INK),
    rect(0, 4, 2, h - 8, BUBBLE_INK),
    rect(w - 2, 4, 2, h - 8, BUBBLE_INK),
    rect(2, 2, 2, 2, BUBBLE_INK),
    rect(w - 4, 2, 2, 2, BUBBLE_INK),
    rect(2, h - 4, 2, 2, BUBBLE_INK),
    rect(w - 4, h - 4, 2, 2, BUBBLE_INK),
  ];
}

/** A stepped tail at the bottom corner nearest the member. */
function tail(w: number, h: number, side: "left" | "right"): PixelRect[] {
  if (side === "right") {
    const x = 4;
    return [
      rect(x + 2, h - 2, 4, 2, BUBBLE_PAPER),
      rect(x, h, 2, 2, BUBBLE_INK),
      rect(x + 2, h, 2, 2, BUBBLE_PAPER),
      rect(x + 4, h, 2, 2, BUBBLE_INK),
      rect(x, h + 2, 4, 2, BUBBLE_INK),
    ];
  }
  const x = w - 10;
  return [
    rect(x, h - 2, 4, 2, BUBBLE_PAPER),
    rect(x + 4, h, 2, 2, BUBBLE_INK),
    rect(x + 2, h, 2, 2, BUBBLE_PAPER),
    rect(x, h, 2, 2, BUBBLE_INK),
    rect(x + 2, h + 2, 4, 2, BUBBLE_INK),
  ];
}

/** A thought's tail: two small rings that step down to the member. */
function thoughtTail(
  w: number,
  h: number,
  side: "left" | "right",
): PixelRect[] {
  const x = side === "right" ? 4 : w - 8;
  const second = side === "right" ? x - 4 : x + 5;
  return [
    rect(x, h + 1, 4, 4, BUBBLE_INK),
    rect(x + 1, h + 2, 2, 2, BUBBLE_PAPER),
    rect(second, h + 6, 3, 3, BUBBLE_INK),
  ];
}

const FRAME = frame(BUBBLE_WIDTH, BUBBLE_HEIGHT);
const TAILS = {
  left: tail(BUBBLE_WIDTH, BUBBLE_HEIGHT, "left"),
  right: tail(BUBBLE_WIDTH, BUBBLE_HEIGHT, "right"),
};
const THOUGHT_TAILS = {
  left: thoughtTail(BUBBLE_WIDTH, BUBBLE_HEIGHT, "left"),
  right: thoughtTail(BUBBLE_WIDTH, BUBBLE_HEIGHT, "right"),
};
const iconRects = (rows: readonly string[]) =>
  gridRects(
    rows,
    5,
    Math.round((BUBBLE_HEIGHT - rows.length * 2) / 2),
    2,
    (cell) => ICON_INKS[cell] ?? null,
  );
const ICON_RECTS = {
  search: iconRects(ICONS.search),
  data: iconRects(ICONS.data),
  code: iconRects(ICONS.code),
  msg: iconRects(ICONS.msg),
  book: iconRects(ICONS.book),
  speak: iconRects(ICONS.speak),
};
const BANG = [
  rect(-1, -1, 6, 12, "#7A4A0C"),
  rect(0, 0, 4, 7, "#F2A93B"),
  rect(-1, 12, 6, 6, "#7A4A0C"),
  rect(0, 13, 4, 4, "#F2A93B"),
];

const float = stylex.keyframes({
  "0%": { transform: "translateY(0px)" },
  "100%": { transform: "translateY(-2px)" },
});
const dot = stylex.keyframes({
  "0%, 15%": { opacity: 0.18 },
  "35%, 100%": { opacity: 1 },
});
const cursor = stylex.keyframes({
  "0%, 49%": { opacity: 1 },
  "50%, 100%": { opacity: 0 },
});
const bang = stylex.keyframes({
  "0%, 100%": { transform: "translateY(0px)" },
  "50%": { transform: "translateY(-2px)" },
});

const styles = stylex.create({
  crisp: { shapeRendering: "crispEdges" },
  float: {
    animationName: {
      default: float,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "2.9s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
  dot: {
    animationName: {
      default: dot,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1.4s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  cursor: {
    animationName: {
      default: cursor,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1s",
    animationTimingFunction: "step-end",
    animationIterationCount: "infinite",
  },
  bang: {
    animationName: {
      default: bang,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.62s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  delay: (seconds: number) => ({
    animationDelay: `${String(seconds)}s`,
  }),
});

/**
 * A pixel bubble over a member, its top left corner at (x, y), with its tail
 * towards the member: on its left when the bubble is on the member's right.
 */
export function RoomBubble({
  kind,
  x,
  y,
  side,
  phase,
}: {
  kind: BubbleKind;
  x: number;
  y: number;
  side: "left" | "right";
  /** Seconds into its float, so that the bubbles do not bob together. */
  phase: number;
}) {
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <g css={[styles.float, styles.delay(-phase)]}>
        <g css={styles.crisp}>
          <PixelGroup rects={FRAME} />
          <PixelGroup
            rects={kind === "think" ? THOUGHT_TAILS[side] : TAILS[side]}
          />
          {kind === "think" || kind === "other" ? null : (
            <PixelGroup rects={ICON_RECTS[kind]} />
          )}
          {kind === "code" ? (
            <rect
              x={11}
              y={14}
              width={8}
              height={2}
              fill={BUBBLE_INK}
              css={styles.cursor}
            />
          ) : null}
          {kind === "other" ? (
            <rect x={10} y={9} width={4} height={4} fill={BUBBLE_INK} />
          ) : null}
          {kind === "think"
            ? [0, 1, 2].map((index) => (
                <rect
                  key={index}
                  x={5 + index * 5}
                  y={10}
                  width={3}
                  height={3}
                  fill={BUBBLE_INK}
                  css={[styles.dot, styles.delay(index * 0.22 - phase)]}
                />
              ))
            : null}
        </g>
      </g>
    </g>
  );
}

/** The amber "!" over a raised hand, its top left corner at (x, y). */
export function HandMark({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${String(x)} ${String(y)})`}>
      <g css={[styles.crisp, styles.bang]}>
        <PixelGroup rects={BANG} />
      </g>
    </g>
  );
}
