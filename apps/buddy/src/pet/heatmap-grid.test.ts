import { expect, test } from "vitest";
import {
  githubHeatmapDays,
  heatmapGrid,
  usageHeatmapDays,
} from "./heatmap-grid.ts";
import { lensCells } from "./lens-cells.ts";
import { dayNumber } from "./local-time.ts";
import { testPetCopy } from "./testing/test-pet-copy.ts";

const TODAY = "2026-11-06";
const grid = heatmapGrid(358, TODAY);
const cellOf = (day: string) => dayNumber(day) - grid.start;

test("each cell of the Claude heatmap reads the usage of its own day", () => {
  const days = usageHeatmapDays(
    grid,
    [
      { day: "2026-11-04", tokens: 312_000_000, costUsd: 250 },
      { day: TODAY, tokens: 1_200_000_000, costUsd: 960 },
    ],
    "2026-11-04",
    testPetCopy,
  );

  expect(days[cellOf("2026-11-03")]).toMatchObject({
    level: null,
    figure: null,
  });
  expect(days[cellOf("2026-11-04")]).toMatchObject({
    level: 2,
    figure: "312M",
    note: "$250",
  });
  expect(days[cellOf("2026-11-05")]).toMatchObject({ level: 0, figure: "0" });
  expect(days.at(-1)).toMatchObject({ level: 4, figure: "1.20B" });
});

test("a GitHub day shows its count, and one from an older Mac app claims no number", () => {
  const github = {
    fetchedAt: 0,
    total: 12,
    start: "2026-11-04",
    levels: "104",
  };
  const figures = (counts?: number[]) =>
    githubHeatmapDays(grid, { ...github, counts }, testPetCopy)
      .slice(-3)
      .map((day) => day.figure);

  expect(figures([2, 0, 10])).toEqual(["2", "0", "10"]);
  expect(figures()).toEqual([null, "0", null]);
});

test("the grown cells never overlap, stay in the width of the grid, and start from the resting grid", () => {
  const atRest = lensCells(grid, { column: 20, row: 3, swell: 0 });
  expect(atRest[20 * 7 + 3].x).toBeCloseTo(20 * grid.pitch + grid.cell / 2);
  expect(atRest[20 * 7 + 3].size).toBeCloseTo(grid.cell);

  for (const column of [0, 7.4, 26, 52]) {
    const cells = lensCells(grid, { column, row: 2.5, swell: 1 });
    for (const [i, cell] of cells.entries()) {
      const below = i % 7 < 6 ? cells.at(i + 1) : undefined;
      const beside = cells.at(i + 7);
      if (below !== undefined && i + 1 < cells.length)
        expect(below.y - cell.y).toBeGreaterThan((below.size + cell.size) / 2);
      if (beside !== undefined && i + 7 < cells.length)
        expect(beside.x - cell.x).toBeGreaterThan(
          (beside.size + cell.size) / 2,
        );
      expect(cell.x - cell.size / 2).toBeGreaterThan(-1);
      expect(cell.x + cell.size / 2).toBeLessThan(grid.width);
    }
  }
});
