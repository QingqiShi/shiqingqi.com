import { z } from "zod";
import {
  subagentId,
  type PromptPart,
  type TranscriptEntry,
} from "../runner/transcript-entry.ts";
import type { Subagent } from "../runner-events/step-subagents.ts";

type Entry<K extends TranscriptEntry["kind"]> = Extract<
  TranscriptEntry,
  { kind: K }
>;

/** A sub-agent as the call that started it names it: its kind and its task. */
export type StartedSubagent = Pick<Subagent, "id" | "type" | "about">;

const agentInput = z.object({
  subagent_type: z.string().optional(),
  description: z.string().optional(),
});

/** One row of an agent's transcript as the sheet shows it. */
export type TranscriptRow = { id: string; at: string } & (
  | { kind: "turn"; midTurn: boolean }
  | { kind: "part"; part: PromptPart }
  | { kind: "text"; text: string }
  | { kind: "thinking"; text: string }
  | {
      kind: "tool";
      use: Entry<"tool_use"> | null;
      /** Null while the call has no result yet. */
      result: Entry<"tool_result"> | null;
    }
  | { kind: "system"; label: string; text: string }
);

/**
 * The rows of an agent's transcript, oldest first. Each message from the
 * runner process gives a turn row, which says whether the message came
 * during a turn, then one row for each part of the message, without the
 * headings, because the rows already show who sent what. Each tool call gets
 * one row with its result, also when the result is in a later entry. A
 * result with no call before it gets a row of its own. A row's `id` comes
 * from its entry's id in `ids`, or else from the entry's position in
 * `entries`.
 */
export function transcriptRows(
  entries: readonly TranscriptEntry[],
  ids?: readonly string[],
): TranscriptRow[] {
  const results = new Map<string, Entry<"tool_result">>();
  const used = new Set<string>();
  for (const entry of entries) {
    if (entry.kind === "tool_use") used.add(entry.id);
    if (entry.kind === "tool_result" && used.has(entry.toolUseId)) {
      results.set(entry.toolUseId, entry);
    }
  }
  return entries.flatMap((entry, index): TranscriptRow[] => {
    const id = ids?.[index] ?? String(index);
    const { at } = entry;
    switch (entry.kind) {
      case "prompt":
        return [
          {
            id: `${id}-turn`,
            at,
            kind: "turn",
            midTurn: entry.midTurn === true,
          },
          ...entry.parts.flatMap((part, place): TranscriptRow[] =>
            part.kind === "heading"
              ? []
              : [{ id: `${id}-${String(place)}`, at, kind: "part", part }],
          ),
        ];
      case "tool_use":
        return [
          {
            id,
            at,
            kind: "tool",
            use: entry,
            result: results.get(entry.id) ?? null,
          },
        ];
      case "tool_result":
        return results.get(entry.toolUseId) === entry
          ? []
          : [{ id, at, kind: "tool", use: null, result: entry }];
      case "system":
        return [
          { id, at, kind: "system", label: entry.label, text: entry.text },
        ];
      default:
        return [{ id, at, kind: entry.kind, text: entry.text }];
    }
  });
}

/** The model and the thinking effort of the last of `entries` that a model wrote; null when none says. */
export function lastModel(
  entries: readonly TranscriptEntry[],
): { model: string; effort: string | null } | null {
  for (const entry of entries.toReversed()) {
    if ("model" in entry && entry.model?.startsWith("claude-") === true) {
      return { model: entry.model, effort: entry.effort ?? null };
    }
  }
  return null;
}

/** The sub-agent that a tool call started, from the call's input; null for any other call. */
export function subagentOf({
  id,
  name,
  input,
}: Pick<Entry<"tool_use">, "id" | "name" | "input">): StartedSubagent | null {
  if (name !== "Agent" || !subagentId.safeParse(id).success) return null;
  const { subagent_type: type, description: about } =
    agentInput.safeParse(input).data ?? {};
  return { id, type: type ?? "", about: about ?? "" };
}

/** How many of `entries`, which are in time order, happened up to the instant `until`; all of them when it is null. */
export function countUntil(
  entries: readonly TranscriptEntry[],
  until: number | null,
): number {
  if (until === null) return entries.length;
  const end = entries.findIndex((entry) => Date.parse(entry.at) > until);
  return end === -1 ? entries.length : end;
}

/** A short summary of a tool call's input for its row: the first line of the command, query, URL, dataset, message or skill, or else of the first text field. */
export function inputSummary(input: unknown): string {
  if (typeof input !== "object" || input === null) return "";
  const fields = new Map<string, unknown>(Object.entries(input));
  const preferred = ["command", "query", "url", "dataset", "message", "skill"]
    .map((key) => fields.get(key))
    .find((value) => typeof value === "string");
  const first =
    preferred ??
    [...fields.values()].find((value) => typeof value === "string");
  return typeof first === "string" ? first.split("\n", 1)[0] : "";
}
