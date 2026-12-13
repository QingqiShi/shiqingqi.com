import { expect, it } from "vitest";
import type { ReplayEvent } from "../runner-events/load-replay-events.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import { buildReplay, workingAt } from "./build-replay.ts";

const second = (s: number) => Date.UTC(2026, 5, 1, 12, 0, s);

const entry = (position: number, kind: string, at: number): MessageLogLine => ({
  id: String(position),
  position,
  agent: "pm",
  kind,
  toAgents: [],
  toEveryone: false,
  body: "",
  at: new Date(second(at)).toISOString(),
});

const event = (
  processStartedAt: string,
  at: number,
  name: string,
  tool: string | null = null,
): ReplayEvent => ({
  at: second(at),
  processStartedAt,
  agent: "pm",
  event: name,
  tool,
  position: null,
  context: null,
  fields: {},
});

it("knows who is in a turn and with which tool, and forgets it when the runner process is interrupted", () => {
  const replay = buildReplay(
    [
      entry(1, "opened", 0),
      entry(2, "private_message", 10),
      entry(3, "private_message", 20),
      entry(4, "interrupted", 30),
      entry(5, "resumed", 40),
      entry(6, "private_message", 60),
    ],
    [
      event("a", 5, "turn_start"),
      event("a", 15, "tool", "bash"),
      event("a", 25, "turn_end"),
      event("a", 26, "turn_start"),
      event("b", 50, "turn_start"),
    ],
    "pm",
  );
  const at = (index: number) => workingAt(replay, replay.lines[index].at);
  expect(at(0)).toBeNull();
  expect(at(1)).toEqual(new Map([["pm", null]]));
  expect(at(2)).toEqual(new Map([["pm", "bash"]]));
  expect(at(3)).toBeNull();
  expect(at(4)).toBeNull();
  expect(at(5)).toEqual(new Map([["pm", null]]));
});
