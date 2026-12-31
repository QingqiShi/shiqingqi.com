import { expect, test } from "vitest";
import { between, columnSlots, focusAt } from "./column-slots.ts";

test.each([30, 143])(
  "a finger that slides over %i days picks each one, where it sees that day",
  (count) => {
    const width = 358;
    const columns = { count, pitch: width / count };
    const picked: number[] = [];
    let farthest = 0;
    for (let x = 0; x <= width; x += 0.5) {
      const column = focusAt(columns, x);
      const centers = columnSlots(columns, { column, row: 0, swell: 1 }).map(
        (slot) => slot.center,
      );
      picked.push(Math.round(column));
      if (x > 20 && x < width - 20)
        farthest = Math.max(farthest, Math.abs(between(centers, column) - x));
    }

    expect([...new Set(picked)]).toEqual(
      Array.from({ length: count }, (_, i) => i),
    );
    expect(farthest).toBeLessThan(5);
  },
);
