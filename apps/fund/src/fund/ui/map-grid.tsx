"use client";

import * as stylex from "@stylexjs/stylex";
import { color } from "@tuja/ui/color.stylex";
import { transition } from "@tuja/ui/primitives/motion.stylex";
import type { StyleProp } from "@tuja/ui/types";
import type { ReactNode } from "react";
import type {
  ReasoningLink,
  WeakestPoint,
} from "../decisions/decisions-schema.ts";
import type { MapLayout } from "./lay-out-map.ts";
import { isWeakestLink } from "./links-of-step.ts";
import { piecesOf, type MapArrow, type MapPiece } from "./pieces-of.ts";

/** What a line may take of the page's gutter, beside the first and the last column. */
const BLEED = 10;

const styles = stylex.create({
  grid: {
    display: "grid",
    position: "relative",
    isolation: "isolate",
  },
  tracks: (columns: string, gap: string, rows: string) => ({
    gridTemplateColumns: columns,
    columnGap: gap,
    gridTemplateRows: rows,
  }),
  outer: (start: string, end: string) => ({
    marginInlineStart: start,
    marginInlineEnd: end,
  }),
  onLines: (start: string, end: string) => ({
    position: "absolute",
    gridColumnStart: "1",
    gridColumnEnd: "-1",
    gridRowStart: start,
    gridRowEnd: end,
  }),
  piece: (
    left: string,
    width: string,
    top: string,
    height: string,
    bottom: string,
  ) => ({
    boxSizing: "border-box",
    left,
    width,
    top,
    height,
    bottom,
    borderWidth: 0,
    borderStyle: "solid",
  }),
  dashed: { borderStyle: "dashed" },
  "bottom-left": (stroke: string, radius: string) => ({
    borderBottomWidth: stroke,
    borderLeftWidth: stroke,
    borderBottomLeftRadius: radius,
  }),
  "bottom-right": (stroke: string, radius: string) => ({
    borderBottomWidth: stroke,
    borderRightWidth: stroke,
    borderBottomRightRadius: radius,
  }),
  "top-left": (stroke: string, radius: string) => ({
    borderTopWidth: stroke,
    borderLeftWidth: stroke,
    borderTopLeftRadius: radius,
  }),
  "top-right": (stroke: string, radius: string) => ({
    borderTopWidth: stroke,
    borderRightWidth: stroke,
    borderTopRightRadius: radius,
  }),
  upright: (stroke: string) => ({ borderLeftWidth: stroke }),
  across: (stroke: string) => ({ borderTopWidth: stroke }),
  // Lines that lead to the same step lie on each other, so their colours are opaque.
  line: {
    borderColor: `color-mix(in srgb, ${color.foreground} 48%, ${color.background})`,
    backgroundColor: `color-mix(in srgb, ${color.foreground} 48%, ${color.background})`,
  },
  weak: { borderColor: color.warning, backgroundColor: color.warning },
  lit: {
    zIndex: 1,
    borderColor: color.foreground,
    backgroundColor: color.foreground,
  },
  faded: {
    borderColor: `color-mix(in srgb, ${color.foreground} 12%, ${color.background})`,
    backgroundColor: `color-mix(in srgb, ${color.foreground} 12%, ${color.background})`,
  },
  // The colour of a line is on its borders, and that of an arrow on its fill.
  open: { backgroundColor: "transparent" },
  anchor: (left: string, top: string) => ({ left, top, width: 0, height: 0 }),
  arrow: (size: string, turn: string) => ({
    position: "absolute",
    left: `calc(${size} / -2)`,
    bottom: 0,
    width: size,
    height: `calc(${size} * .85)`,
    clipPath: "polygon(0 0, 100% 0, 50% 100%)",
    transformOrigin: "50% 100%",
    rotate: turn,
  }),
});

const TURNS: Record<MapArrow["points"], string> = {
  down: "0deg",
  left: "90deg",
  up: "180deg",
  right: "-90deg",
};

function LinePiece({
  piece,
  stroke,
  scale,
  isWeak,
  tone,
}: {
  piece: MapPiece;
  stroke: number;
  scale: number;
  isWeak: boolean;
  tone: StyleProp;
}) {
  const [start, end] = piece.lines;
  const width = `${String(stroke)}px`;
  return (
    <span
      css={[
        transition.colors,
        styles.onLines(String(start + 1), String(end + 1)),
        styles.piece(
          piece.left,
          piece.width,
          piece.top,
          piece.height ?? "auto",
          piece.height === null ? piece.bottom : "auto",
        ),
        isWeak && styles.dashed,
        piece.corner === null
          ? styles.upright(width)
          : piece.corner === "across"
            ? styles.across(width)
            : styles[piece.corner](width, `${String(8 * scale)}px`),
        tone,
        styles.open,
      ]}
    />
  );
}

function LineArrow({
  arrow,
  scale,
  tone,
}: {
  arrow: MapArrow;
  scale: number;
  tone: StyleProp;
}) {
  return (
    <span
      css={[
        styles.onLines(String(arrow.line + 1), String(arrow.line + 2)),
        styles.anchor(arrow.left, arrow.top),
      ]}
    >
      <span
        css={[
          transition.colors,
          tone,
          styles.arrow(`${String(scale < 1 ? 5 : 8)}px`, TURNS[arrow.points]),
        ]}
      />
    </span>
  );
}

/** The links of a map as lines, in the places that its layout gives them. The steps are the children, each at the lines of the grid that `cellPlace` gives. */
export function MapGrid({
  layout,
  weakest,
  isLit = null,
  scale = 1,
  children,
}: {
  layout: MapLayout;
  weakest: Pick<WeakestPoint, "from" | "step"> | null;
  /** Whether a link stands out; null when all lines look the same. */
  isLit?: ((link: Pick<ReasoningLink, "from" | "to">) => boolean) | null;
  /** The scale that the layout was made with. */
  scale?: number;
  children: ReactNode;
}) {
  const { columns, gap, channels, outer, routes } = layout;
  const beside = (room: number) => `${String(Math.max(0, room - BLEED))}px`;
  return (
    <div
      css={[
        styles.grid,
        styles.tracks(
          `repeat(${String(columns)}, minmax(0, 1fr))`,
          `${String(gap)}px`,
          `${channels.map((height) => `auto ${String(height)}px`).join(" ")} auto`,
        ),
        styles.outer(beside(outer.start), beside(outer.end)),
      ]}
    >
      {routes.map((route) => {
        const isWeak = isWeakestLink({ weakest }, route);
        const stands = isLit?.(route) ?? false;
        const stroke = scale === 1 && (isWeak || stands) ? 2 : 1;
        const tone = [
          styles.line,
          stands && styles.lit,
          isWeak && styles.weak,
          isLit !== null && !stands && styles.faded,
        ];
        const { pieces, arrows } = piecesOf(route, {
          stroke,
          scale,
        });
        return (
          <span key={`${route.from} ${route.to}`} aria-hidden>
            {pieces.map((piece, index) => (
              <LinePiece
                key={index}
                piece={piece}
                stroke={stroke}
                scale={scale}
                isWeak={isWeak}
                tone={tone}
              />
            ))}
            {arrows.map((arrow) => (
              <LineArrow
                key={arrow.points}
                arrow={arrow}
                scale={scale}
                tone={tone}
              />
            ))}
          </span>
        );
      })}
      {children}
    </div>
  );
}
