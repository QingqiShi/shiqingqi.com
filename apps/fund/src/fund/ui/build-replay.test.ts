import { expect, it } from "vitest";
import type { RecordLine } from "../views/load-meeting.ts";
import type { ReplayEvent } from "../views/load-replay-events.ts";
import { buildReplay, workingAt } from "./build-replay.ts";

const second = (s: number) => Date.UTC(2026, 5, 1, 12, 0, s);

const entry = (position: number, kind: string, at: number): RecordLine => ({
  id: String(position),
  position,
  seat: "pm",
  kind,
  toSeats: [],
  toEveryone: false,
  body: "",
  at: new Date(second(at)).toISOString(),
});

const event = (
  run: string,
  at: number,
  name: string,
  tool: string | null = null,
): ReplayEvent => ({
  at: second(at),
  run,
  seat: "pm",
  event: name,
  tool,
  position: null,
});

it("knows who is in a turn and with which tool, and forgets it when the run is cut off", () => {
  const replay = buildReplay(
    [
      entry(1, "opened", 0),
      entry(2, "message", 10),
      entry(3, "message", 20),
      entry(4, "interrupted", 30),
      entry(5, "resumed", 40),
      entry(6, "message", 60),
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
