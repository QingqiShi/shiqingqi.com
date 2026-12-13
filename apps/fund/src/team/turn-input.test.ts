import { describe, expect, it } from "vitest";
import { TurnInput } from "./turn-input.ts";

const result = (text: string) => ({
  type: "result",
  subtype: "success",
  result: text,
});

describe("TurnInput", () => {
  it("sends the turn's message and ends the input at the first result", async () => {
    const turn = new TurnInput("[go]");
    const input = turn.input();
    expect((await input.next()).value?.message.content).toBe("[go]");
    const next = input.next();
    turn.read(result("[report]"));
    expect((await next).done).toBe(true);
    expect(turn.said()).toBe("[report]");
  });

  it("counts only the last result, as after a sub-agent in the background", async () => {
    const turn = new TurnInput("[go]");
    await turn.input().next();
    turn.read(result("[waiting for the sub-agent]"));
    turn.read(result("[report]"));
    expect(turn.said()).toBe("[report]");
  });
});
