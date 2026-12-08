import { describe, expect, it } from "vitest";
import { mapLimited } from "./map-limited.ts";

describe("mapLimited", () => {
  it("runs at most `limit` at once and keeps the results in input order", async () => {
    let running = 0;
    let most = 0;
    const results = await mapLimited(
      [30, 5, 20, 1, 10],
      2,
      async (ms, index) => {
        running++;
        most = Math.max(most, running);
        await new Promise((resolve) => setTimeout(resolve, ms));
        running--;
        return [index, ms];
      },
    );
    expect(most).toBe(2);
    expect(results).toEqual([
      [0, 30],
      [1, 5],
      [2, 20],
      [3, 1],
      [4, 10],
    ]);
  });
});
