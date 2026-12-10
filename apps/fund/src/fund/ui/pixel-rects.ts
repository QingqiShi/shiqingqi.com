/** One run of a sprite's row as a rectangle, in sprite cells. */
export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
}

/** How far a run goes under its neighbours, in sprite cells. */
const SEAM = 0.3;

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * A sprite as rectangles, one for each run of one colour, as Buddy draws its
 * pet. The agents scale and move, so the browser smooths their edges, and
 * where two smoothed edges meet, the room shows through. So each run extends
 * a little under the run on its right and under the row below it.
 * `isOnMore` says that more is drawn under the last row, such as the body
 * under a hat.
 */
export function pixelRects(
  rows: readonly string[],
  yOffset: number,
  pick: (cell: string) => string | null,
  { xOffset = 0, isOnMore = false } = {},
): PixelRect[] {
  const at = (ry: number, x: number) => {
    if (ry >= rows.length) return isOnMore && ry === rows.length ? "" : null;
    const row = rows[ry];
    return x < row.length ? pick(row[x]) : null;
  };
  const out: PixelRect[] = [];
  rows.forEach((row, ry) => {
    const y = ry + yOffset;
    let x = 0;
    while (x < row.length) {
      const fill = at(ry, x);
      if (fill === null) {
        x += 1;
        continue;
      }
      let end = x + 1;
      while (at(ry, end) === fill) end += 1;
      const width = end - x + (at(ry, end) === null ? 0 : SEAM);
      out.push({ x: x + xOffset, y, width: round(width), height: 1, fill });
      let from = x;
      while (from < end) {
        if (at(ry + 1, from) === null) {
          from += 1;
          continue;
        }
        let to = from + 1;
        while (to < end && at(ry + 1, to) !== null) to += 1;
        out.push({
          x: from + xOffset,
          y: y + 0.5,
          width: to - from,
          height: 0.5 + SEAM,
          fill,
        });
        from = to;
      }
      x = end;
    }
  });
  return out;
}

/** The same grid one cell to `unit`, with no seams, for the small icons and props of the room. */
export function gridRects(
  rows: readonly string[],
  x0: number,
  y0: number,
  unit: number,
  pick: (cell: string) => string | null,
): PixelRect[] {
  return rows.flatMap((row, ry) =>
    Array.from({ length: row.length }, (_, cx) => cx).flatMap((cx) => {
      const fill = pick(row[cx]);
      return fill === null
        ? []
        : [
            {
              x: x0 + cx * unit,
              y: y0 + ry * unit,
              width: unit,
              height: unit,
              fill,
            },
          ];
    }),
  );
}
