import { clamp } from "./clamp.ts";
import { fillTemplate } from "./fill-template.ts";
import { formatTokens, formatUsd, withCommas } from "./format-tokens.ts";
import {
  DAY_MS,
  dayFromNumber,
  dayNumber,
  localTime,
  weekdayOf,
} from "./local-time.ts";
import { textWidth } from "./svg.ts";
import type { PetCopy, PetGithub, UsageDay } from "./types.ts";

export const HEAT_WEEKS = 53;
/** The size of a cell over the distance from one cell to the next. */
export const CELL_SHARE = 14 / 17;
/** The font size of the months and the key. */
export const LABEL_SIZE = 11;
/** The size of a swatch in the key. */
export const SWATCH_SIZE = 10;
/** How far the ring around today is from its cell, and how thick it is. */
export const RING_GAP = 2;
export const RING_STROKE = 1.5;
/** The room that this ring takes past the last column. */
const RING_ROOM = RING_GAP + RING_STROKE / 2;

/** Where the cells of a year are: a column for each week, from Monday down to Sunday, with today in the last column. */
export type HeatmapGrid = {
  width: number;
  height: number;
  /** The top of the first row, below the names of the months. */
  top: number;
  /** The distance from one cell to the next. */
  pitch: number;
  cell: number;
  /** The day number of the first cell. */
  start: number;
  /** The number of cells. The last one is today. */
  count: number;
};

export function heatmapGrid(width: number, today: string): HeatmapGrid {
  const pitch = (width - RING_ROOM) / (HEAT_WEEKS - 1 + CELL_SHARE);
  const top = 18;
  const count = (HEAT_WEEKS - 1) * 7 + weekdayOf(today) + 1;

  return {
    width,
    height: Math.ceil(top + 7 * pitch + 18),
    top,
    pitch,
    cell: pitch * CELL_SHARE,
    start: dayNumber(today) - count + 1,
    count,
  };
}

/** A point of the drawing. */
export type Point = { x: number; y: number };
/** A place in the resting grid, counted in cells. It can be between two cells. */
export type Place = { column: number; row: number };

export function placeOfIndex(index: number): Place {
  return { column: Math.floor(index / 7), row: index % 7 };
}

export function indexOfPlace({ column, row }: Place) {
  return Math.round(column) * 7 + Math.round(row);
}

/** The nearest place that has a day. The last week ends today. */
export function placeInGrid(grid: HeatmapGrid, place: Place): Place {
  const last = placeOfIndex(grid.count - 1);
  const column = clamp(place.column, 0, last.column);
  const lastRow = Math.round(column) === last.column ? last.row : 6;

  return { column, row: clamp(place.row, 0, lastRow) };
}

export function centerOf(grid: HeatmapGrid, { column, row }: Place): Point {
  return {
    x: column * grid.pitch + grid.cell / 2,
    y: grid.top + row * grid.pitch + grid.cell / 2,
  };
}

export function placeAt(grid: HeatmapGrid, { x, y }: Point): Place {
  return {
    column: (x - grid.cell / 2) / grid.pitch,
    row: (y - grid.top - grid.cell / 2) / grid.pitch,
  };
}

/** The names of the months over the columns that they start in. When they do not all fit, every second one shows. */
export function monthLabels(grid: HeatmapGrid, copy: PetCopy) {
  const starts: Array<{ x: number; label: string }> = [];
  for (let c = 0; c < HEAT_WEEKS; c++) {
    const first = Array.from({ length: 7 }, (_, r) =>
      dayFromNumber(grid.start + c * 7 + r),
    ).find((day) => day.endsWith("-01"));
    if (first !== undefined)
      starts.push({
        x: c * grid.pitch,
        label: copy.months[Number(first.slice(5, 7)) - 1] ?? "",
      });
  }
  const place = (labels: typeof starts) => {
    let freeX = 0;
    const placed: typeof starts = [];
    for (const { x, label } of labels) {
      const labelWidth = textWidth(label, LABEL_SIZE);
      const at = Math.min(x, grid.width - labelWidth);
      if (at < freeX) continue;
      placed.push({ x: at, label });
      freeX = at + labelWidth + 6;
    }

    return placed;
  };
  const every = place(starts);

  return every.length === starts.length
    ? every
    : place(starts.filter((_, i) => (starts.length - 1 - i) % 2 === 0));
}

/** The key under the grid, from less to more, which ends at the last column. */
export function heatmapKey(grid: HeatmapGrid, copy: PetCopy) {
  const { less, more } = copy.heatmap;
  const swatches = textWidth(less, LABEL_SIZE) + 3;
  const end = swatches + 5 * (SWATCH_SIZE + 2) + 2;
  const right = (HEAT_WEEKS - 1) * grid.pitch + grid.cell;
  const x = right - end - textWidth(more, LABEL_SIZE);

  return {
    y: grid.height - 12,
    lessX: x,
    swatchX: (level: number) => x + swatches + level * (SWATCH_SIZE + 2),
    moreX: x + end,
  };
}

/** What one day of a heatmap says. */
export type HeatmapDay = {
  date: string;
  /** The shade, from 0 to 4, or null for a day before the first one with data. */
  level: number | null;
  /** The number that the cell shows once it is large enough, or null when nobody knows it. */
  figure: string | null;
  /** What the label adds to the date. */
  note: string | null;
  /** The day in words, for a screen reader. */
  spoken: string;
};

function dateText(day: number, copy: PetCopy) {
  const { month, date, weekday } = localTime(day * DAY_MS, 0);

  return fillTemplate(copy.heatmap.date, {
    month: copy.months[month - 1] ?? "",
    d: date,
    weekday: copy.weekdays[weekday] ?? "",
  });
}

function daysOf(
  grid: HeatmapGrid,
  read: (day: number) => Omit<HeatmapDay, "date" | "spoken"> & { said: string },
  copy: PetCopy,
): HeatmapDay[] {
  return Array.from({ length: grid.count }, (_, i) => {
    const { said, ...day } = read(grid.start + i);
    const date = dateText(grid.start + i, copy);
    const words = [date, said, day.note ?? ""];

    return {
      ...day,
      date,
      spoken: words.filter((word) => word !== "").join(" · "),
    };
  });
}

/** The Claude usage of each day, shaded by its share of the busiest day. */
export function usageHeatmapDays(
  grid: HeatmapGrid,
  days: readonly UsageDay[],
  firstDay: string,
  copy: PetCopy,
) {
  const used = new Map(days.map((d) => [dayNumber(d.day), d]));
  const max = Math.max(1, ...days.map((d) => d.tokens));
  const first = dayNumber(firstDay);

  return daysOf(
    grid,
    (n) => {
      if (n < first)
        return {
          level: null,
          figure: null,
          note: copy.heatmap.notStarted,
          said: "",
        };
      const { tokens, costUsd } = used.get(n) ?? { tokens: 0, costUsd: 0 };
      const figure = formatTokens(tokens);

      return {
        level:
          tokens === 0 ? 0 : Math.min(4, 1 + Math.floor((tokens / max) * 3.99)),
        figure,
        note: costUsd > 0 ? formatUsd(costUsd) : null,
        said: fillTemplate(copy.heatmap.tokens, { n: figure }),
      };
    },
    copy,
  );
}

/** The GitHub contributions of each day. A Mac app from before the counts sends only the shade. */
export function githubHeatmapDays(
  grid: HeatmapGrid,
  { start, levels, counts }: PetGithub,
  copy: PetCopy,
) {
  const first = dayNumber(start);

  return daysOf(
    grid,
    (n) => {
      if (n < first) return { level: null, figure: null, note: null, said: "" };
      const level = Number(levels[n - first] ?? "0");
      const count = counts?.[n - first] ?? (level === 0 ? 0 : null);
      if (count === null)
        return {
          level,
          figure: null,
          note: copy.heatmap.contributed,
          said: "",
        };
      const figure = withCommas(count);

      return {
        level,
        figure,
        note: null,
        said: fillTemplate(copy.heatmap.contributions, { n: figure }),
      };
    },
    copy,
  );
}
