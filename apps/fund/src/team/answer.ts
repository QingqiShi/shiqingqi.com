/**
 * The longest tool answer a seat gets, in UTF-8 bytes; a longer one is cut
 * with a note. The agent process does not give a seat an answer of more
 * than about 25,000 tokens or 50 kB, and gives a path in its place.
 */
export const MAX_ANSWER_BYTES = 40_000;

/** What a tool of the seats gives back. */
export type ToolAnswer = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

function cut(text: string, limit: number): string {
  const total = Buffer.byteLength(text);
  if (total <= limit) return text;
  let bytes = 0;
  let shown = "";
  for (const char of text) {
    bytes += Buffer.byteLength(char);
    if (bytes > limit) break;
    shown += char;
  }
  return `${shown}\n\n[The answer has ${String(total)} bytes; only the first ${String(limit)} are shown. Ask for less, or write the output to a file and read it in parts.]`;
}

/** A tool answer of `value`, as text, cut at `limit` bytes. */
export function answer(
  value: unknown,
  isError = false,
  limit = MAX_ANSWER_BYTES,
): ToolAnswer {
  const text = cut(
    typeof value === "string" ? value : JSON.stringify(value),
    limit,
  );
  return { content: [{ type: "text", text }], ...(isError ? { isError } : {}) };
}
