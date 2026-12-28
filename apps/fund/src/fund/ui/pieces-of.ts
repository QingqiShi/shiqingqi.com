import type { Across, Down, MapRoute, Turn } from "./lay-out-map.ts";

/** A box that stands on lines of the map's grid, as CSS gives it. */
export interface MapBox {
  /** The lines of the grid between which the box stands, from 0. */
  lines: [number, number];
  left: string;
  width: string;
  top: string;
  /** The height, or null for a box that ends `bottom` from the last line. */
  height: string | null;
  bottom: string;
}

/** A part of a line, which a box draws with its borders: one upright, one across, and a round corner between them. */
export interface MapPiece extends MapBox {
  corner:
    | "bottom-left"
    | "bottom-right"
    | "top-left"
    | "top-right"
    /** Only the upright border. */
    | null
    /** Only the border across. */
    | "across";
}

export interface MapArrow {
  line: number;
  left: string;
  top: string;
  points: "down" | "up" | "left" | "right";
}

/** A width of the map at which the order of two places shows. The order is the same at every width. */
const A_WIDTH = 343;
/** The length of a line's first part after a turn, when the next turn is rows away. */
const STUB = 10;
const ARROW_LENGTH = 7;
/** Space between the tip of an arrow and its step. */
const ARROW_GAP = 1.5;

const isUpright = (a: Turn, b: Turn) =>
  a.x.pct === b.x.pct && a.x.px === b.x.px;
const isAbove = (a: Down, b: Down) =>
  a.line === b.line ? a.px < b.px : a.line < b.line;

const moveBy = <Place extends { px: number }>(place: Place, px: number) => ({
  ...place,
  px: place.px + px,
});

/** The boxes that draw a line, one for each corner, and its arrows. `stroke` is the width of the line in whole pixels: a browser rounds a border to whole pixels, and the borders of two boxes must meet. */
export function piecesOf(
  { turns, isLoop }: MapRoute,
  { stroke, scale }: { stroke: number; scale: number },
): { pieces: MapPiece[]; arrows: MapArrow[] } {
  const xAt = ({ pct, px }: Across) => (pct * A_WIDTH * scale) / 100 + px;
  const box = (
    [left, right]: [Across, Across],
    [top, bottom]: [Down, Down],
  ): MapBox => {
    const isShort = top.line === bottom.line;
    return {
      lines: [top.line, isShort ? top.line + 1 : bottom.line],
      left: `calc(${String(left.pct)}% + ${String(left.px)}px)`,
      width: `calc(${String(right.pct - left.pct)}% + ${String(right.px - left.px)}px)`,
      top: `${String(top.px)}px`,
      height: isShort ? `${String(bottom.px - top.px)}px` : null,
      bottom: `${String(-bottom.px)}px`,
    };
  };

  const half = stroke / 2;
  const tip = turns[turns.length - 1];
  const before = turns[turns.length - 2];
  const points = isUpright(before, tip)
    ? "down"
    : xAt(before.x) < xAt(tip.x)
      ? "right"
      : "left";
  const moved = (turn: Turn, back: number): Turn =>
    points === "down"
      ? { x: turn.x, y: { ...turn.y, px: turn.y.px - back * scale } }
      : {
          x: {
            ...turn.x,
            px: turn.x.px + (points === "right" ? -back : back) * scale,
          },
          y: turn.y,
        };
  const path = [
    ...turns.slice(0, -1),
    moved(tip, ARROW_GAP + ARROW_LENGTH - 1),
  ];

  const around = (from: Turn, corner: Turn, to: Turn): MapPiece => {
    const [high, across] = isUpright(from, corner) ? [from, to] : [to, from];
    const isRight = xAt(across.x) < xAt(corner.x);
    const isBottom = isAbove(high.y, corner.y);
    return {
      ...box(
        isRight
          ? [across.x, moveBy(corner.x, half)]
          : [moveBy(corner.x, -half), across.x],
        isBottom
          ? [high.y, moveBy(corner.y, half)]
          : [moveBy(corner.y, -half), high.y],
      ),
      corner: `${isBottom ? "bottom" : "top"}-${isRight ? "right" : "left"}`,
    };
  };
  /** A place on the way from `a` to `b` where one box ends and the next begins. */
  const between = (a: Turn, b: Turn): Turn =>
    isUpright(a, b)
      ? {
          x: a.x,
          y: {
            ...a.y,
            px: a.y.px + (isAbove(a.y, b.y) ? STUB : -STUB) * scale,
          },
        }
      : {
          x: { pct: (a.x.pct + b.x.pct) / 2, px: (a.x.px + b.x.px) / 2 },
          y: a.y,
        };

  const [first, second] = path;
  const pieces: MapPiece[] =
    path.length === 2
      ? [
          points === "down"
            ? {
                ...box(
                  [moveBy(first.x, -half), moveBy(first.x, half)],
                  [first.y, second.y],
                ),
                corner: null,
              }
            : {
                ...box(
                  points === "right"
                    ? [first.x, second.x]
                    : [second.x, first.x],
                  [moveBy(first.y, -half), moveBy(first.y, half)],
                ),
                corner: "across",
              },
        ]
      : path
          .slice(1, -1)
          .map((corner, index) =>
            around(
              index === 0 ? first : between(path[index], corner),
              corner,
              index === path.length - 3
                ? path[index + 2]
                : between(corner, path[index + 2]),
            ),
          );
  const arrowAt = ({ x, y }: Turn, to: MapArrow["points"]): MapArrow => ({
    line: y.line,
    left: `calc(${String(x.pct)}% + ${String(x.px)}px)`,
    top: `${String(y.px)}px`,
    points: to,
  });
  const arrows = [arrowAt(moved(tip, ARROW_GAP), points)];
  if (isLoop) {
    // The lane of a loop is long and most lines go down, so an arrow shows that it goes up.
    const { x } = turns[1];
    const line = turns[0].y.line - 1;
    arrows.push(arrowAt({ x, y: { line, px: 9 * scale } }, "up"));
  }
  return { pieces, arrows };
}
