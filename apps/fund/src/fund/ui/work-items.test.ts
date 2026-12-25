import { expect, it } from "vitest";
import type { TranscriptEntry } from "../runner/transcript-entry.ts";
import type { MessageLogLine } from "../views/load-team-session.ts";
import {
  chatItems,
  feedEntries,
  startedSubagents,
  workItems,
  type FeedTranscript,
} from "./work-items.ts";

const at = (second: number) =>
  new Date(Date.UTC(2026, 11, 4, 11, 0, second)).toISOString();

const transcript = (name: string, all: TranscriptEntry[]): FeedTranscript => {
  const entries = feedEntries(all);
  return {
    entries,
    ids: entries.map((_, index) => `${name}-${String(index)}`),
  };
};

const call = (
  second: number,
  id: string,
  name: string,
  input: Record<string, string>,
): TranscriptEntry => ({
  line: second,
  at: at(second),
  kind: "tool_use",
  id,
  name,
  input,
});

const result = (
  second: number,
  toolUseId: string,
  isError = false,
): TranscriptEntry => ({
  line: second,
  at: at(second),
  kind: "tool_result",
  toolUseId,
  content: "x",
  isError,
});

const words = (second: number, text: string): TranscriptEntry => ({
  line: second,
  at: at(second),
  kind: "text",
  text,
});

const watch = { symbol: "abc", conclusion: "Watch it." };

const manager = transcript("pm", [
  words(1, "Start."),
  call(2, "toolu_a", "Agent", {
    subagent_type: "researcher",
    description: "Read the filings",
  }),
  call(3, "b", "bash", { command: "ls" }),
  result(4, "b"),
  call(6, "c", "write_watch_case", watch),
  result(7, "c", true),
  call(8, "d", "write_watch_case", watch),
  result(9, "d"),
  call(10, "e", "write_watch_case", watch),
  call(11, "f", "SendMessage", { to: "sub", message: "Check the notes." }),
  result(12, "f", true),
  call(13, "g", "SendMessage", { to: "sub", message: "Check the notes." }),
  result(14, "g"),
  words(15, "Done. "),
]);

const work = workItems(
  manager,
  startedSubagents(manager.entries).map((subagent) => ({
    subagent,
    transcript: transcript("sub", [words(5, "Found it.")]),
  })),
);

it("tells what the manager and its sub-agent said, whom it sent or asked again, and only the judgements that the server took, in order", () => {
  expect(
    work.map((item) =>
      item.kind === "words"
        ? [item.subagent?.type ?? "pm", item.text]
        : item.kind === "sent"
          ? ["sent", item.subagent.about]
          : item.kind === "askedAgain"
            ? ["asked again", item.text]
            : [item.decision.kind, item.at],
    ),
  ).toEqual([
    ["pm", "Start."],
    ["sent", "Read the filings"],
    ["researcher", "Found it."],
    ["case", Date.parse(at(8))],
    ["asked again", "Check the notes."],
    ["pm", "Done."],
  ]);
});

it("joins the message log in time order, without the note that repeats the manager's last words", () => {
  const line = (position: number, kind: string, body: string) => ({
    line: {
      id: kind,
      position,
      agent: "pm",
      kind,
      toAgents: [],
      toEveryone: false,
      body,
      at: at(0),
    } satisfies MessageLogLine,
    happenedAt: Date.parse(at(position)),
  });
  const items = chatItems(
    [line(0, "opened", ""), line(16, "note", "Done."), line(17, "closed", "")],
    work,
  );
  expect(items.at(0)?.line?.kind).toBe("opened");
  expect(items.at(-1)?.line?.kind).toBe("closed");
  expect(items).toHaveLength(work.length + 2);
});
