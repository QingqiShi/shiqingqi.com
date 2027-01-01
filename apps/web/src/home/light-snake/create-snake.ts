export interface Cell {
  x: number;
  y: number;
}

export type Heading = "up" | "down" | "left" | "right";

const MOVES: Record<Heading, Cell> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
const HEADINGS = ["up", "right", "down", "left"] as const;

export const START_LENGTH = 6;
const GROWTH = 3;

const wrap = (value: number, size: number) => ((value % size) + size) % size;

interface Board {
  columns: number;
  rows: number;
  /** True while something lies over a cell, so that food there would not show. */
  isCovered?: (cell: Cell) => boolean;
}

/**
 * A snake on a board without walls: it leaves at one edge and comes in at the
 * other. Only its own body stops it. The cells of the body keep counting past
 * the edges, so that a drawing can follow it over an edge as one line.
 */
export function createSnake(board: Board, random: () => number = Math.random) {
  const row = Math.floor(board.rows / 2);
  const column = Math.floor(board.columns * 0.3);
  let body: Cell[] = Array.from({ length: START_LENGTH }, (_, i) => ({
    x: column - i,
    y: row,
  }));
  let heading: Heading = "right";
  let turns: Heading[] = [];
  let growth = 0;
  let isAlive = true;

  const at = (cell: Cell) =>
    wrap(cell.y, board.rows) * board.columns + wrap(cell.x, board.columns);
  const ahead = (to: Heading): Cell => ({
    x: body[0].x + MOVES[to].x,
    y: body[0].y + MOVES[to].y,
  });
  const isFree = (cell: Cell) => {
    // The end of the tail moves on in the same step.
    const rest = growth > 0 ? body : body.slice(0, -1);
    return !rest.some((part) => at(part) === at(cell));
  };
  /** How many cells it can still reach from there, up to its own length. */
  const roomFrom = (start: Cell) => {
    const seen = new Set([...body.map(at), at(start)]);
    const reached = [start];
    for (const cell of reached) {
      if (reached.length >= body.length) break;
      for (const move of Object.values(MOVES)) {
        const next = { x: cell.x + move.x, y: cell.y + move.y };
        if (seen.has(at(next))) continue;
        seen.add(at(next));
        reached.push(next);
      }
    }
    return Math.min(reached.length, body.length);
  };
  const placeFood = (): Cell => {
    const taken = new Set(body.map(at));
    const free = Array.from({ length: board.rows * board.columns }, (_, i) => ({
      x: i % board.columns,
      y: Math.floor(i / board.columns),
    })).filter((cell) => !taken.has(at(cell)));
    // The buttons of the page lie over the first rows.
    const inSight = free.filter(
      (cell) =>
        cell.y >= 3 &&
        cell.y < board.rows - 1 &&
        cell.x >= 1 &&
        cell.x < board.columns - 1 &&
        !board.isCovered?.(cell),
    );
    const choice = inSight.length > 0 ? inSight : free;
    // On a full board the food lies under the snake, whose next step is its last.
    return choice[Math.floor(random() * choice.length)] ?? { x: 0, y: 0 };
  };
  let food = placeFood();

  const isOpposite = (a: Heading, b: Heading) =>
    MOVES[a].x + MOVES[b].x === 0 && MOVES[a].y + MOVES[b].y === 0;

  /** Turns to the food by itself, and never into its own body when it can avoid it. */
  const steer = () => {
    const distance = (cell: Cell) => {
      const dx = Math.abs(wrap(cell.x, board.columns) - food.x);
      const dy = Math.abs(wrap(cell.y, board.rows) - food.y);
      // It goes round what lies over the board, where nobody would see it.
      return (
        dx +
        dy +
        (board.isCovered?.({
          x: wrap(cell.x, board.columns),
          y: wrap(cell.y, board.rows),
        })
          ? 100
          : 0) +
        // It does not go where its own body would shut it in.
        (body.length - roomFrom(cell)) * 1000
      );
    };
    const best = HEADINGS.filter(
      (to) => !isOpposite(to, heading) && isFree(ahead(to)),
    )
      .sort(
        (a, b) =>
          distance(ahead(a)) -
          distance(ahead(b)) -
          (a === heading ? 0.5 : 0) +
          (b === heading ? 0.5 : 0),
      )
      .at(0);
    if (best) turns = best === heading ? [] : [best];
  };

  return {
    get body(): readonly Cell[] {
      return body;
    },
    get food() {
      return food;
    },
    get isAlive() {
      return isAlive;
    },
    /** Keeps the last two turns, so that a quick U-turn needs no exact timing. */
    turn(to: Heading) {
      const from = turns.at(-1) ?? heading;
      if (to === from || isOpposite(to, from)) return;
      turns = [...turns, to].slice(-2);
    },
    steer,
    /**
     * Gets ready to go on after a stop: it forgets the turns that still waited,
     * and turns away when its own body is right ahead.
     */
    resume() {
      turns = [];
      if (!isFree(ahead(heading))) steer();
    },
    /** Moves one cell. True when the snake ate the food there. */
    step() {
      if (!isAlive) return false;
      heading = turns.at(0) ?? heading;
      turns = turns.slice(1);
      const head = ahead(heading);
      if (!isFree(head)) {
        isAlive = false;
        return false;
      }
      body = [head, ...(growth > 0 ? body : body.slice(0, -1))];
      if (growth > 0) growth--;
      if (at(head) !== at(food)) return false;
      growth += GROWTH;
      food = placeFood();
      return true;
    },
  };
}
