import * as stylex from "@stylexjs/stylex";
import { motionConstants } from "@tuja/ui/primitives/motion.stylex";
import type { Hat, MemberLook, Tint } from "./member-looks.ts";
import { PixelGroup } from "./pixel-group.tsx";
import { pixelRects, type PixelRect } from "./pixel-rects.ts";

/** What a member is doing, as its body shows it. */
export type MemberPose =
  | "neutral"
  | "idle"
  | "think"
  | "code"
  | "data"
  | "search"
  | "book"
  | "msg"
  | "speak"
  | "other"
  | "hand";

/** Buddy's body, inks and hats, copied from `apps/buddy/src/pet/scene-svg.ts` and recoloured for each member. */
const BODY = [
  ".....oooooo.....",
  "...oobbbbbboo...",
  "..obbbbbbbbbbo..",
  ".obbbbbbbbbbbbo.",
  ".obbEEbbbbEEbbo.",
  "obbbEEbbbbEEbbbo",
  "obbcbbbmmbbbcbbo",
  "obbbbbbbbbbbbbbo",
  "obdbbbbbbbbbbdbo",
  ".oddbbbbbbbbddo.",
  "..oodddddddoo...",
  "....ooooooo.....",
];
const FACE: Partial<Record<string, string>> = {
  c: "#F7A8A8",
  m: "#2E2420",
};
const EYE = "#2E2420";

const TINTS: Record<Tint, { b: string; d: string; o: string }> = {
  cream: { b: "#FFF4E6", d: "#EBD9C2", o: "#6B5A48" },
  steel: { b: "#E8EEF7", d: "#C8D3E4", o: "#4D5B70" },
  rose: { b: "#FFE8EE", d: "#F2C6D1", o: "#86505E" },
  sky: { b: "#E3F2FC", d: "#BCDCF1", o: "#456279" },
  mint: { b: "#E6F6EA", d: "#C2E4CB", o: "#4A6C55" },
  peach: { b: "#FFECDD", d: "#F2CBAE", o: "#85604A" },
  lilac: { b: "#F0E9FB", d: "#D5C7EE", o: "#62567D" },
  lemon: { b: "#FFF8D9", d: "#EEDDA2", o: "#7A6A3B" },
};

const HAT_INK: Partial<Record<string, string>> = {
  Y: "#FFD54A",
  y: "#D9A21B",
  r: "#E25A5A",
  R: "#F49A9A",
  n: "#2F4A7A",
  N: "#5677B3",
  k: "#3A2E28",
  B: "#3A6DB5",
  L: "#86B7EE",
  g: "#3F8F4A",
  G: "#8FD17A",
  O: "#F08C3A",
  h: "#FFC98A",
  w: "#FFFFFF",
  p: "#E8559A",
  P: "#F9A8D4",
  t: "#7A5230",
};

/** A hat sits in Buddy's crown place; `overlap` of its rows lie over the top of the body. */
const HATS: Record<
  Hat,
  { rows: string[]; overlap: number; sway: boolean; x?: number }
> = {
  crown: {
    rows: [".....Y.YY.Y.....", ".....YYYYYY.....", ".....yYrrYy....."],
    overlap: 0,
    sway: true,
  },
  guard: {
    rows: [
      "......nnnn......",
      ".....nNNNNn.....",
      "....nnnYYnnn....",
      "...kkkkkkkkkk...",
    ],
    overlap: 1,
    sway: false,
  },
  beret: {
    rows: [
      "........t.......",
      "....rRRrrrr.....",
      "...rrrrrrrrrr...",
      "....rrrrrrrrrr..",
    ],
    overlap: 1,
    sway: true,
  },
  phones: {
    rows: [
      "......BBBBBB......",
      "....BB......BB....",
      "...B..........B...",
      "..B............B..",
      "..B............B..",
      ".BBB..........BBB.",
      "BLLB..........BLLB",
      "BLLB..........BLLB",
      "BBBB..........BBBB",
      ".BB............BB.",
    ],
    overlap: 7,
    sway: false,
    x: -1,
  },
  cap: {
    rows: ["......gggg......", ".....gGGGgg.....", ".....gggggggGGG."],
    overlap: 1,
    sway: true,
  },
  beanie: {
    rows: [
      ".......ww.......",
      "......OOOO......",
      ".....OhOhOO.....",
      "....hhhhhhhh....",
    ],
    overlap: 1,
    sway: true,
  },
  sprout: {
    rows: [".....GG...GG....", "......GGgGG.....", "........g......."],
    overlap: 0,
    sway: true,
  },
  bow: {
    rows: ["........PP.PP...", "........PpppP...", ".........p.p...."],
    overlap: 0,
    sway: true,
  },
};

/** A raised arm on the right, from two rows over the head down to the shoulder. */
const ARM = [
  "...............ooo.",
  "..............obbbo",
  "..............obbbo",
  "...............obo.",
  "...............obo.",
  "..............obo..",
  "..............obo..",
  "..............bbo..",
];

/** The body's rows sit above its feet, which are at y 0. */
const BODY_TOP = -BODY.length;

function tintTable<Value>(make: (tint: Tint) => Value): Record<Tint, Value> {
  return {
    cream: make("cream"),
    steel: make("steel"),
    rose: make("rose"),
    sky: make("sky"),
    mint: make("mint"),
    peach: make("peach"),
    lilac: make("lilac"),
    lemon: make("lemon"),
  };
}

const BODIES = tintTable((tint) =>
  pixelRects(BODY, BODY_TOP, (cell) => {
    if (cell === ".") return null;
    if (cell === "E") return TINTS[tint].b;
    if (cell === "o" || cell === "b" || cell === "d") return TINTS[tint][cell];
    return FACE[cell] ?? null;
  }),
);
const EYES = pixelRects(BODY, BODY_TOP, (cell) => (cell === "E" ? EYE : null));
const ARMS = tintTable((tint) =>
  pixelRects(ARM, BODY_TOP - 2, (cell) =>
    cell === "o" || cell === "b" ? TINTS[tint][cell] : null,
  ),
);

function hatRects(hat: Hat): PixelRect[] {
  const { rows, overlap, x } = HATS[hat];
  return pixelRects(
    rows,
    BODY_TOP - (rows.length - overlap),
    (cell) => HAT_INK[cell] ?? null,
    { xOffset: x ?? 0, isOnMore: true },
  );
}
const HAT_RECTS: Record<Hat, PixelRect[]> = {
  crown: hatRects("crown"),
  guard: hatRects("guard"),
  beret: hatRects("beret"),
  phones: hatRects("phones"),
  cap: hatRects("cap"),
  beanie: hatRects("beanie"),
  sprout: hatRects("sprout"),
  bow: hatRects("bow"),
};

/** How far above its feet a member's head reaches with its hat, in cells. */
export function memberHeight(look: MemberLook): number {
  const { rows, overlap } = HATS[look.hat];
  return BODY.length + rows.length - overlap;
}

const EYE_SHIFTS: Partial<Record<MemberPose, string>> = {
  think: "translate(.5 -.55)",
  book: "translate(0 .55)",
  code: "translate(.35 .3)",
  data: "translate(.35 .3)",
  search: "translate(-.3 .2)",
  hand: "translate(.3 -.3)",
};

/** Squash and stretch about the feet, in Buddy's manner: up, then wide and tall. */
const breathe = stylex.keyframes({
  "0%": { transform: "translateY(0px) rotate(0deg) scale(1.03,0.968)" },
  "100%": { transform: "translateY(0px) rotate(0deg) scale(0.978,1.034)" },
});
const typing = stylex.keyframes({
  "0%": { transform: "translateY(0px) rotate(0deg) scale(1.035,0.962)" },
  "100%": { transform: "translateY(-0.4px) rotate(0deg) scale(0.982,1.03)" },
});
const perk = stylex.keyframes({
  "0%, 80%, 100%": { transform: "translateY(0px) rotate(0deg) scale(1,1)" },
  "84%": { transform: "translateY(0px) rotate(0deg) scale(1.08,0.9)" },
  "89%": { transform: "translateY(-1.5px) rotate(0deg) scale(0.94,1.08)" },
  "93%": { transform: "translateY(0px) rotate(0deg) scale(1.07,0.92)" },
  "96.5%": { transform: "translateY(0px) rotate(0deg) scale(0.985,1.025)" },
});
const ponder = stylex.keyframes({
  "0%, 100%": { transform: "rotate(0deg)" },
  "22%, 46%": { transform: "rotate(-6deg)" },
  "66%, 84%": { transform: "rotate(3.5deg)" },
});
const read = stylex.keyframes({
  "0%, 100%": { transform: "rotate(0deg) translateY(0px)" },
  "35%, 62%": { transform: "rotate(3deg) translateY(0.25px)" },
});
const pickMe = stylex.keyframes({
  "0%, 100%": { transform: "translateY(0px) rotate(0deg) scale(1,1)" },
  "14%": { transform: "translateY(0px) rotate(0deg) scale(1.08,0.9)" },
  "32%": { transform: "translateY(-1.7px) rotate(0deg) scale(0.94,1.07)" },
  "50%": { transform: "translateY(0px) rotate(0deg) scale(1.07,0.92)" },
  "64%": { transform: "translateY(0px) rotate(0deg) scale(0.99,1.012)" },
});
const hop = stylex.keyframes({
  "0%": { transform: "translateY(0px) rotate(0deg) scale(1,1)" },
  "10%": { transform: "translateY(0px) rotate(0deg) scale(1.13,0.83)" },
  "19%": { transform: "translateY(-1.6px) rotate(0deg) scale(0.9,1.14)" },
  "37%": { transform: "translateY(-4.2px) rotate(0deg) scale(1.02,0.98)" },
  "53%": { transform: "translateY(-1.2px) rotate(0deg) scale(0.93,1.1)" },
  "58%": { transform: "translateY(0px) rotate(0deg) scale(1.16,0.81)" },
  "70%": { transform: "translateY(-1px) rotate(0deg) scale(0.97,1.04)" },
  "80%": { transform: "translateY(0px) rotate(0deg) scale(1.07,0.93)" },
  "90%": { transform: "translateY(0px) rotate(0deg) scale(0.985,1.02)" },
  "100%": { transform: "translateY(0px) rotate(0deg) scale(1,1)" },
});
const wave = stylex.keyframes({
  "0%": { transform: "rotate(-16deg)" },
  "100%": { transform: "rotate(12deg)" },
});
const sway = stylex.keyframes({
  "0%": { transform: "rotate(-4.5deg)" },
  "100%": { transform: "rotate(4.5deg)" },
});
const blink = stylex.keyframes({
  "0%, 27%, 31%, 66%, 70%, 72.5%, 76%, 100%": { transform: "scaleY(1)" },
  "29%, 68%, 74%": { transform: "scaleY(0.1)" },
});
const look = stylex.keyframes({
  "0%, 22%, 48%, 74%, 100%": { transform: "translate(0px, 0px)" },
  "25%, 44%": { transform: "translate(-0.55px, 0px)" },
  "77%, 90%": { transform: "translate(0.55px, 0.25px)" },
});
const scan = stylex.keyframes({
  "0%, 100%": { transform: "translate(-0.45px, 0.1px)" },
  "50%": { transform: "translate(0.45px, 0.1px)" },
});

const styles = stylex.create({
  feet: { transformOrigin: "8px 0px" },
  hatBase: { transformOrigin: "8px -12px" },
  shoulder: { transformOrigin: "15.5px -6.5px" },
  eyes: { transformBox: "fill-box", transformOrigin: "center" },
  breathe: {
    animationName: {
      default: breathe,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1.7s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
  breatheSlow: {
    animationName: {
      default: breathe,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "2.3s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
  typeFast: {
    animationName: {
      default: typing,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.34s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
  type: {
    animationName: {
      default: typing,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.52s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
  talk: {
    animationName: {
      default: typing,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.42s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
  perk: {
    animationName: {
      default: perk,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "9.2s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  ponder: {
    animationName: {
      default: ponder,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "5.3s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  read: {
    animationName: {
      default: read,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "3.7s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  pickMe: {
    animationName: {
      default: pickMe,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1.15s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  wave: {
    animationName: {
      default: wave,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.48s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
  sway: {
    animationName: {
      default: sway,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1.45s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
  swayFast: {
    animationName: {
      default: sway,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "0.68s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
    animationDirection: "alternate",
  },
  blink: {
    animationName: {
      default: blink,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "6.1s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  look: {
    animationName: {
      default: look,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "11s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  scan: {
    animationName: {
      default: scan,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1.3s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  hop: {
    animationName: {
      default: hop,
      [motionConstants.REDUCED_MOTION]: "none",
    },
    animationDuration: "1s",
    animationTimingFunction: "ease-in-out",
    animationFillMode: "both",
  },
  hopLater: {
    animationDelay: "0.75s",
  },
  delay: (seconds: number) => ({
    animationDelay: `${String(-seconds)}s`,
  }),
});

const BREATHS: Record<MemberPose, stylex.StyleXStyles> = {
  neutral: styles.breathe,
  idle: styles.breathe,
  think: styles.breatheSlow,
  code: styles.typeFast,
  data: styles.type,
  search: styles.type,
  book: styles.breathe,
  msg: styles.type,
  speak: styles.talk,
  other: styles.breathe,
  hand: styles.breathe,
};
const MOVES: Partial<Record<MemberPose, stylex.StyleXStyles>> = {
  neutral: styles.perk,
  idle: styles.perk,
  think: styles.ponder,
  book: styles.read,
  hand: styles.pickMe,
};
const GAZES: Partial<Record<MemberPose, stylex.StyleXStyles>> = {
  neutral: styles.look,
  idle: styles.look,
  book: styles.scan,
};

/**
 * One member of the team as Buddy's body in its own tint and hat, with its
 * feet at (8, 0) in sprite cells. It breathes, blinks and moves as its pose
 * says; `hop` makes it jump once, when it acts (`now`) or a message reaches
 * it (`later`), and a new `hopKey` makes it jump again.
 */
export function MemberSprite({
  look: { tint, hat },
  pose: memberPose,
  phase,
  hop: jump,
  hopKey,
}: {
  look: MemberLook;
  pose: MemberPose;
  /** Seconds into its loops, so that the members do not breathe together. */
  phase: number;
  hop: "now" | "later" | null;
  hopKey: string;
}) {
  const swayStyle =
    memberPose === "code" || memberPose === "hand"
      ? styles.swayFast
      : styles.sway;
  return (
    <g
      key={jump === null ? "still" : hopKey}
      css={[
        styles.feet,
        jump !== null && styles.hop,
        jump === "later" && styles.hopLater,
      ]}
    >
      <g css={[styles.feet, MOVES[memberPose], styles.delay(phase)]}>
        <g css={[styles.feet, BREATHS[memberPose], styles.delay(phase)]}>
          <PixelGroup rects={BODIES[tint]} />
          {memberPose === "hand" ? (
            <g css={[styles.shoulder, styles.wave, styles.delay(phase)]}>
              <PixelGroup rects={ARMS[tint]} />
            </g>
          ) : null}
          <g transform={EYE_SHIFTS[memberPose]}>
            <g css={[GAZES[memberPose], styles.delay(phase)]}>
              <g css={[styles.eyes, styles.blink, styles.delay(phase * 2.3)]}>
                <PixelGroup rects={EYES} />
              </g>
            </g>
          </g>
          <g
            css={[
              styles.hatBase,
              HATS[hat].sway && swayStyle,
              styles.delay(phase),
            ]}
          >
            <PixelGroup rects={HAT_RECTS[hat]} />
          </g>
        </g>
      </g>
    </g>
  );
}
