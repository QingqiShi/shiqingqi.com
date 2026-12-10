import * as stylex from "@stylexjs/stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import type { Box } from "./over-box.ts";
import { PixelArt } from "./pixel-art.tsx";
import { gridRects, type PixelRect } from "./pixel-rects.ts";

/** What a bubble holds: a tool's icon, three dots for thinking, lines of speech, or one dot for any other tool. */
export type BubbleKind =
  "think" | "code" | "data" | "search" | "msg" | "book" | "speak" | "other";

/** The bubble's own line and fill colours, which stay the same in light and dark, as Buddy's do. */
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

const BUBBLE_WIDTH = 24;
export const BUBBLE_HEIGHT = 22;
export const BUBBLE_BOX: Box = {
  x: 0,
  y: 0,
  width: BUBBLE_WIDTH,
  height: BUBBLE_HEIGHT,
};

const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
): PixelRect => ({ x, y, width, height, fill });

/** The bubble frame, as in Buddy: a 2-unit outline, cut corners and a soft shadow. */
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

/** A stepped tail at the bottom left corner, the one nearest the agent. */
function tail(h: number): PixelRect[] {
  const x = 4;
  return [
    rect(x + 2, h - 2, 4, 2, BUBBLE_PAPER),
    rect(x, h, 2, 2, BUBBLE_INK),
    rect(x + 2, h, 2, 2, BUBBLE_PAPER),
    rect(x + 4, h, 2, 2, BUBBLE_INK),
    rect(x, h + 2, 4, 2, BUBBLE_INK),
  ];
}

/** A thought's tail: two small rings that step down to the agent. */
function thoughtTail(h: number): PixelRect[] {
  const x = 4;
  return [
    rect(x, h + 1, 4, 4, BUBBLE_INK),
    rect(x + 1, h + 2, 2, 2, BUBBLE_PAPER),
    rect(x - 4, h + 6, 3, 3, BUBBLE_INK),
  ];
}

const FRAME = frame(BUBBLE_WIDTH, BUBBLE_HEIGHT);
const TAIL = tail(BUBBLE_HEIGHT);
const THOUGHT_TAIL = thoughtTail(BUBBLE_HEIGHT);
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
const CURSOR = rect(11, 14, 8, 2, BUBBLE_INK);
const OTHER = rect(10, 9, 4, 4, BUBBLE_INK);
const DOTS = [0, 1, 2].map((index) =>
  rect(5 + index * 5, 10, 3, 3, BUBBLE_INK),
);
/** The parts of each bubble that do not move. */
const STILL: Record<BubbleKind, PixelRect[]> = {
  think: [...FRAME, ...THOUGHT_TAIL],
  other: [...FRAME, ...TAIL, OTHER],
  search: [...FRAME, ...TAIL, ...ICON_RECTS.search],
  data: [...FRAME, ...TAIL, ...ICON_RECTS.data],
  code: [...FRAME, ...TAIL, ...ICON_RECTS.code],
  msg: [...FRAME, ...TAIL, ...ICON_RECTS.msg],
  book: [...FRAME, ...TAIL, ...ICON_RECTS.book],
  speak: [...FRAME, ...TAIL, ...ICON_RECTS.speak],
};
export const HAND_MARK_BOX: Box = { x: -1, y: -1, width: 6, height: 20 };
const BANG = [
  rect(-1, -1, 6, 12, "#7A4A0C"),
  rect(0, 0, 4, 7, "#F2A93B"),
  rect(-1, 12, 6, 6, "#7A4A0C"),
  rect(0, 13, 4, 4, "#F2A93B"),
];

const float = stylex.keyframes({
  "0%": { transform: "translateY(0%)" },
  "100%": { transform: "translateY(-9.091%)" },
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
  "0%, 100%": { transform: "translateY(0%)" },
  "50%": { transform: "translateY(-10%)" },
});

const styles = stylex.create({
  whole: { position: "absolute", inset: 0 },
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
 * A pixel bubble to the right of an agent, with its tail pointing at the
 * agent. It fills a positioned parent that has the shape of `BUBBLE_BOX`.
 */
export function RoomBubble({
  kind,
  phase,
}: {
  kind: BubbleKind;
  /** Offset in seconds into its float animation, so that the bubbles do not bob together. */
  phase: number;
}) {
  return (
    <div css={[styles.whole, styles.float, styles.delay(-phase)]}>
      <PixelArt rects={STILL[kind]} box={BUBBLE_BOX} isCrisp />
      {kind === "code" ? (
        <PixelArt
          rects={[CURSOR]}
          box={CURSOR}
          of={BUBBLE_BOX}
          isCrisp
          css={styles.cursor}
        />
      ) : null}
      {kind === "think"
        ? DOTS.map((dotRect, index) => (
            <PixelArt
              key={dotRect.x}
              rects={[dotRect]}
              box={dotRect}
              of={BUBBLE_BOX}
              isCrisp
              css={[styles.dot, styles.delay(index * 0.22 - phase)]}
            />
          ))
        : null}
    </div>
  );
}

/** The amber "!" over a raised hand. It fills a positioned parent that has the shape of `HAND_MARK_BOX`. */
export function HandMark() {
  return (
    <PixelArt rects={BANG} box={HAND_MARK_BOX} isCrisp css={styles.bang} />
  );
}
