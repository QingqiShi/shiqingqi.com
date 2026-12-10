import { describe, expect, it } from "vitest";
import type { TranscriptEntry } from "../runner/transcript-entry.ts";
import { countUntil, transcriptRows } from "./transcript-rows.ts";

const at = (second: number) =>
  new Date(Date.UTC(2026, 11, 4, 11, 0, second)).toISOString();

const entries: TranscriptEntry[] = [
  {
    line: 0,
    at: at(0),
    kind: "prompt",
    parts: [
      { kind: "heading", text: "Messages for you:" },
      {
        kind: "report",
        text: "Risk Officer (finished; report to you): Done.",
        agent: "risk",
        to: ["pm"],
        toEveryone: false,
        body: "Done.",
      },
    ],
  },
  {
    line: 1,
    at: at(1),
    kind: "tool_use",
    id: "a",
    name: "bash",
    input: { command: "ls" },
  },
  {
    line: 2,
    at: at(2),
    kind: "tool_use",
    id: "b",
    name: "get_data",
    input: {},
  },
  {
    line: 3,
    at: at(3),
    kind: "tool_result",
    toolUseId: "b",
    content: "{}",
    isError: false,
  },
  {
    line: 4,
    at: at(4),
    kind: "tool_result",
    toolUseId: "z",
    content: "lost",
    isError: true,
  },
  {
    line: 5,
    at: at(5),
    kind: "tool_result",
    toolUseId: "a",
    content: "x.md",
    isError: false,
  },
];

describe("transcriptRows", () => {
  it("puts a turn's start before its message, drops the headings, and gives each call what it gave, a late result too", () => {
    const rows = transcriptRows(entries);
    expect(rows.map((row) => row.kind)).toEqual([
      "turn",
      "part",
      "tool",
      "tool",
      "tool",
    ]);
    expect(rows[2]).toMatchObject({
      use: { id: "a" },
      result: { content: "x.md" },
    });
    expect(rows[3]).toMatchObject({
      use: { id: "b" },
      result: { content: "{}" },
    });
    expect(rows[4]).toMatchObject({ use: null, result: { toolUseId: "z" } });
  });

  it("shows a call as still running while its result is past the playhead", () => {
    const shown = entries.slice(0, countUntil(entries, Date.parse(at(4))));
    expect(transcriptRows(shown)[2]).toMatchObject({
      use: { id: "a" },
      result: null,
    });
  });
});
