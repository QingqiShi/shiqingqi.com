import type {
  PromptPart,
  TranscriptEntry,
} from "../runner/transcript-entry.ts";

type Entry<K extends TranscriptEntry["kind"]> = Extract<
  TranscriptEntry,
  { kind: K }
>;

/** One row of an agent's transcript as the sheet shows it. */
export type TranscriptRow = { id: string; at: string } & (
  | { kind: "turn" }
  | { kind: "part"; part: PromptPart }
  | { kind: "text"; text: string }
  | { kind: "thinking"; text: string }
  | {
      kind: "tool";
      use: Entry<"tool_use"> | null;
      /** Null while the call has given nothing yet. */
      result: Entry<"tool_result"> | null;
    }
  | { kind: "system"; label: string; text: string }
);

/**
 * The rows of an agent's transcript, oldest first: a turn's start before each
 * message of the program, each part of that message on its own (the
 * headings left out, as the rows show who sent what), and each tool call
 * with what it gave, also when the result came in a later part. A result
 * with no call before it stands alone. `ids` are positions in `entries`,
 * which only grows, so a row keeps its id.
 */
export function transcriptRows(
  entries: readonly TranscriptEntry[],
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
    const id = String(index);
    const { at } = entry;
    switch (entry.kind) {
      case "prompt":
        return [
          { id: `${id}-turn`, at, kind: "turn" },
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

/** How many of `entries`, which run in time, happened by the instant `until`; all of them when it is null. */
export function countUntil(
  entries: readonly TranscriptEntry[],
  until: number | null,
): number {
  if (until === null) return entries.length;
  const end = entries.findIndex((entry) => Date.parse(entry.at) > until);
  return end === -1 ? entries.length : end;
}

/** A few words of a tool call's input, for its row: what it ran, looked for, read or said. */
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
