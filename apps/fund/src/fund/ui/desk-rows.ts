import { ROOM_WIDTH } from "./room-backdrop.tsx";

/** How far left of its desk's middle an agent sits. */
export const SIT_X = -6;

/** Splits `count` into `rows` rows. When it does not divide evenly, the earlier rows get one more. */
function rowSizes(count: number, rows: number): number[] {
  return Array.from(
    { length: rows },
    (_, row) => Math.floor(count / rows) + (row < count % rows ? 1 : 0),
  );
}

/** How the desks of `count` agents stand: how many in each row, how wide each one's column is, and how large they are drawn. */
export function deskRows(count: number) {
  const columns = count >= 7 ? 4 : 3;
  return {
    sizes: rowSizes(count, Math.ceil(count / columns)),
    column: ROOM_WIDTH / columns,
    scale: columns === 4 ? 0.8 : 1,
  };
}

/** How far right of the middle of its row the desk at `index` stands. */
export function deskOffset(
  index: number,
  size: number,
  column: number,
): number {
  return (index - (size - 1) / 2) * column;
}

/** How far right of the middle of the room the first of `count` agents sits, as a share of the room's width. */
export function firstSeat(count: number): number {
  const { sizes, column, scale } = deskRows(count);
  return (deskOffset(0, sizes[0], column) + SIT_X * scale) / ROOM_WIDTH;
}
