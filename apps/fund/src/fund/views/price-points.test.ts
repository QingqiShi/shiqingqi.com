import { expect, test } from "vitest";
import { pricePoints, thinCloses } from "./price-points.ts";

test("puts every close in the share units of the price now, across a split", () => {
  const points = pricePoints(
    {
      symbol: "AAA",
      closes: [
        { date: "2026-06-08", close: 1000 },
        { date: "2026-06-09", close: 1200 },
        { date: "2026-06-10", close: 121 },
      ],
      splits: [
        { symbol: "AAA", date: "2026-06-10", numerator: 10, denominator: 1 },
      ],
    },
    { price: 125, date: "2026-06-11" },
  );
  expect(points.map(({ price }) => price)).toEqual([100, 120, 121, 125]);
});

test("the price now replaces the close of its own day", () => {
  const points = pricePoints(
    {
      symbol: "AAA",
      closes: [
        { date: "2026-06-08", close: 10 },
        { date: "2026-06-09", close: 11 },
      ],
      splits: [],
    },
    { price: 12, date: "2026-06-09" },
  );
  expect(points).toEqual([
    { date: "2026-06-08", price: 10 },
    { date: "2026-06-09", price: 12 },
  ]);
});

test("a long line keeps its last close and the days that it marks", () => {
  const closes = Array.from({ length: 1000 }, (_, index) => ({
    date: String(index),
    close: index,
  }));
  const thinned = thinCloses(closes, new Set(["501"]));
  expect(thinned.length).toBeLessThan(260);
  expect(thinned.at(-1)?.date).toBe("999");
  expect(thinned.some(({ date }) => date === "501")).toBe(true);
});
