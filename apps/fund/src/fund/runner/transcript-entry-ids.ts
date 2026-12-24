import type { TranscriptEntry } from "./transcript-entry.ts";

/** An id for each of `entries`, which are of one agent session: its line, and its place among the entries of that line. */
export function transcriptEntryIds(
  agentSession: string,
  entries: readonly TranscriptEntry[],
): string[] {
  let line = -1;
  let inLine = 0;
  return entries.map((entry) => {
    inLine = entry.line === line ? inLine + 1 : 0;
    line = entry.line;
    return `${agentSession}-${String(entry.line)}-${String(inLine)}`;
  });
}
