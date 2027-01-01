import { describe, expect, it } from "vitest";
import { createSnake } from "./create-snake.ts";

describe("createSnake", () => {
  it("leaves at one edge and comes in at the other", () => {
    const snake = createSnake({ columns: 12, rows: 12 }, () => 0);
    for (let i = 0; i < 30; i++) snake.step();
    expect(snake.isAlive).toBe(true);
  });

  it("stops when it runs into its own body", () => {
    const snake = createSnake({ columns: 12, rows: 12 }, () => 0);
    for (const heading of ["down", "left", "up"] as const) {
      snake.turn(heading);
      snake.step();
    }
    expect(snake.isAlive).toBe(false);
  });

  it("puts the food on a free cell when only the edge of the board is free", () => {
    const snake = createSnake({ columns: 8, rows: 1 });
    expect([3, 4]).toContain(snake.food.x);
  });
});
