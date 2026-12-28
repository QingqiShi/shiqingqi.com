import { CONCLUSION } from "../decisions/decisions-schema.ts";
import type { MapLink } from "./lay-out-map.ts";

const MOST_IN_ROW = 3;

export interface Places {
  columns: number;
  /** The step in each column of each row, from the top. */
  rows: (string | null)[][];
  /** The links that close a loop. They go up; every other link goes down, or across to the step beside it. */
  loops: ReadonlySet<MapLink>;
}

/** The links that lead back to a step on the way to them, in a search that starts at the steps that nothing causes. */
function backLinks(ids: readonly string[], links: readonly MapLink[]) {
  const back: MapLink[] = [];
  const caused = new Set(links.map(({ to }) => to));
  const state = new Map<string, "open" | "done">();
  const visit = (id: string) => {
    state.set(id, "open");
    for (const link of links) {
      if (link.from !== id) continue;
      const next = state.get(link.to);
      if (next === "open") back.push(link);
      else if (next === undefined) visit(link.to);
    }
    state.set(id, "done");
  };
  const starts = [
    ...ids.filter((id) => !caused.has(id)),
    ...ids.filter((id) => caused.has(id)),
  ];
  for (const id of starts) if (!state.has(id)) visit(id);
  return back;
}

/** Few links without which the map has no loop. Of two that do the same, the one that leads back in the order of the steps closes the loop. */
function closingLinks(ids: readonly string[], links: readonly MapLink[]) {
  const orderOf = new Map(ids.map((id, index) => [id, index]));
  const leadsBack = ({ from, to }: MapLink) =>
    (orderOf.get(from) ?? 0) > (orderOf.get(to) ?? Infinity);
  const loops = new Set<MapLink>();
  let open = links;
  while (backLinks(ids, open).length > 0) {
    const left = open.map((link) => ({
      link,
      loops: backLinks(
        ids,
        open.filter((other) => other !== link),
      ).length,
    }));
    const fewest = Math.min(...left.map((option) => option.loops));
    const best = left.filter((option) => option.loops === fewest);
    const { link } = best.find((option) => leadsBack(option.link)) ?? best[0];
    loops.add(link);
    open = open.filter((other) => other !== link);
  }
  // A link taken out early may close no loop now that others are out.
  for (const link of loops) {
    if (backLinks(ids, [...open, link]).length > 0) continue;
    loops.delete(link);
    open = [...open, link];
  }
  return loops;
}

/** Fills rows from the conclusion upwards: a step can stand in a row when all that it causes stands below. The step with the longest chain of causes goes first. */
function fillRows(ids: readonly string[], links: readonly MapLink[]) {
  const causesOf = (id: string) =>
    links.filter(({ to }) => to === id).map(({ from }) => from);
  const depths = new Map<string, number>();
  const depthOf = (id: string): number => {
    const known = depths.get(id);
    if (known !== undefined) return known;
    const depth = 1 + Math.max(-1, ...causesOf(id).map(depthOf));
    depths.set(id, depth);
    return depth;
  };
  const rows: string[][] = [];
  const placed = new Set<string>([CONCLUSION]);
  while (placed.size <= ids.length) {
    const row = ids
      .filter(
        (id) =>
          !placed.has(id) &&
          links.every(({ from, to }) => from !== id || placed.has(to)),
      )
      .toSorted((a, b) => depthOf(b) - depthOf(a))
      .slice(0, MOST_IN_ROW);
    for (const id of row) placed.add(id);
    rows.unshift(row);
  }
  return rows;
}

/** A link between two places in the grid. */
interface Reach {
  from: number;
  to: number;
  isLoop: boolean;
}

interface Grid {
  columns: number;
  rows: number;
}

/** What a link costs that goes up, or across to a step that is not beside its cause. The map has no way to draw it. */
const UNDRAWABLE = 1000;
/** The most steps for which the search is wide. The maps that the portfolio manager writes now have fewer. */
const WIDE_SEARCH_STEPS = 16;
const TRIES = 12_000;
/** With fewer steps than this, two columns are enough, and leave more room for the words. */
const THREE_COLUMN_STEPS = 7;

/**
 * How hard the map is to read: rows, first causes far from the top, and links
 * that are long, that cross, or that must go around a step.
 */
function costOf(
  reaches: readonly Reach[],
  firstCauses: readonly number[],
  slotOf: readonly number[],
  stepIn: readonly number[],
  { columns, rows }: Grid,
): number {
  let cost = 0;
  let top = rows;
  let last = 0;
  for (const slot of slotOf) {
    const row = Math.floor(slot / columns);
    top = Math.min(top, row);
    last = Math.max(last, row);
  }
  cost += 3 * (last - top);
  for (const step of firstCauses) {
    cost += 1.5 * (Math.floor(slotOf[step] / columns) - top);
  }
  const lines = reaches.map(({ from, to, isLoop }) => {
    const start = Math.floor(slotOf[from] / columns);
    const x = slotOf[from] % columns;
    const bottom = to === -1 ? last + 1 : Math.floor(slotOf[to] / columns);
    const end = to === -1 ? x : slotOf[to] % columns;
    if (isLoop) {
      if (bottom >= start) cost += UNDRAWABLE;
      cost += 2 * (start - bottom) + 3 * Math.max(0, Math.abs(x - end) - 1);
      return null;
    }
    if (bottom === start && Math.abs(x - end) === 1) {
      cost += 1;
      return null;
    }
    if (bottom <= start) {
      cost += UNDRAWABLE;
      return null;
    }
    const isClear = (column: number) => {
      for (let row = start + 1; row < bottom; row += 1) {
        if (stepIn[row * columns + column] !== -1) return false;
      }
      return true;
    };
    const passed = bottom - start - 1;
    cost += Math.abs(x - end);
    if (x === end && isClear(x)) cost += 0.8 * passed;
    else {
      cost += 2.5 * passed;
      if (passed > 0 && !isClear(x) && !isClear(end)) cost += 1.5;
    }
    return { top: start, bottom, x, end, to };
  });
  for (let i = 0; i < lines.length; i += 1) {
    const a = lines[i];
    if (a === null) continue;
    for (let j = i + 1; j < lines.length; j += 1) {
      const b = lines[j];
      if (b === null || (b.to === a.to && a.to !== -1)) continue;
      const from = Math.max(a.top, b.top);
      const until = Math.min(a.bottom, b.bottom);
      if (until <= from) continue;
      const apart = (row: number) =>
        a.x +
        ((a.end - a.x) * (row - a.top)) / (a.bottom - a.top) -
        b.x -
        ((b.end - b.x) * (row - b.top)) / (b.bottom - b.top);
      if (apart(from) * apart(until) < -1e-9) cost += 2;
    }
  }
  return cost;
}

/** Numbers from 0 up to 1 that look random and are the same each time, so that a map never changes its shape. */
function sameNumbers() {
  let state = 20_261;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

/** Gives each step a row and a column: at most three in a row, every step above what it causes or beside it, and the links short with few crossings. */
export function placeSteps(
  ids: readonly string[],
  links: readonly MapLink[],
): Places {
  const loops = closingLinks(ids, links);
  const forward = links.filter((link) => !loops.has(link));
  const filled = fillRows(ids, forward);
  const isWide = ids.length <= WIDE_SEARCH_STEPS;
  const widest = Math.max(1, ...filled.map((row) => row.length));
  // With a third column, the lines of a map can stand side by side from their first causes on.
  const columns =
    isWide && widest === 2 && ids.length >= THREE_COLUMN_STEPS ? 3 : widest;
  const grid = { columns, rows: filled.length };
  const indexOf = new Map(ids.map((id, index) => [id, index]));
  const reaches = links.map((link): Reach => ({
    from: indexOf.get(link.from) ?? -1,
    to: indexOf.get(link.to) ?? -1,
    isLoop: loops.has(link),
  }));
  const firstCauses = ids.flatMap((id, index) =>
    forward.some(({ to }) => to === id) ? [] : [index],
  );
  let stepIn = filled.flatMap((row) =>
    Array.from({ length: columns }, (_, column) =>
      column < row.length ? (indexOf.get(row[column]) ?? -1) : -1,
    ),
  );
  const slotOf = ids.map((_, index) => stepIn.indexOf(index));
  const swap = (a: number, b: number) => {
    const [first, second] = [stepIn[a], stepIn[b]];
    stepIn[a] = second;
    stepIn[b] = first;
    if (first !== -1) slotOf[first] = b;
    if (second !== -1) slotOf[second] = a;
  };
  const cost = () => costOf(reaches, firstCauses, slotOf, stepIn, grid);
  let now = cost();
  if (columns > 1 && isWide) {
    // It also takes some swaps that make the map worse, fewer and fewer of them, to get past an arrangement that no single swap makes better.
    const next = sameNumbers();
    let best = { cost: now, stepIn: [...stepIn] };
    for (let index = 0; index < TRIES; index += 1) {
      const heat = 6 * (1 - index / TRIES) ** 2 + 0.05;
      const a = slotOf[Math.floor(next() * ids.length)];
      const b = Math.floor(next() * stepIn.length);
      if (a === b) continue;
      swap(a, b);
      const changed = cost();
      if (changed <= now || next() < Math.exp((now - changed) / heat)) {
        now = changed;
        if (now < best.cost - 1e-9) best = { cost: now, stepIn: [...stepIn] };
      } else swap(a, b);
    }
    stepIn = best.stepIn;
    now = best.cost;
    stepIn.forEach((step, slot) => {
      if (step !== -1) slotOf[step] = slot;
    });
  }
  for (let improved = true; improved;) {
    improved = false;
    for (let a = 0; a < stepIn.length; a += 1) {
      for (let b = a + 1; b < stepIn.length; b += 1) {
        if (stepIn[a] === -1 && stepIn[b] === -1) continue;
        swap(a, b);
        const changed = cost();
        if (changed < now - 1e-9) {
          now = changed;
          improved = true;
        } else swap(a, b);
      }
    }
  }
  const rows = filled
    .map((_, row) =>
      stepIn
        .slice(row * columns, (row + 1) * columns)
        .map((step) => (step === -1 ? null : ids[step])),
    )
    .filter((row) => row.some((id) => id !== null));
  const used = Array.from({ length: columns }, (_, column) => column).filter(
    (column) => rows.some((row) => row[column] !== null),
  );
  return {
    columns: used.length,
    rows: rows.map((row) => used.map((column) => row[column])),
    loops,
  };
}
