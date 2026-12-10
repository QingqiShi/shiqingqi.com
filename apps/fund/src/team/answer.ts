import { plainText } from "./plain-text.ts";

/**
 * The longest tool answer an agent gets, in UTF-8 bytes; a longer one is cut
 * with a note. The agent process does not give an agent an answer of more
 * than about 25,000 tokens or 50 kB, and gives a path in its place.
 */
export const MAX_ANSWER_BYTES = 40_000;

/** What a tool of the agents gives back. */
export type ToolAnswer = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

function cut(text: string): string {
  const total = Buffer.byteLength(text);
  if (total <= MAX_ANSWER_BYTES) return text;
  let bytes = 0;
  let delivered = "";
  for (const char of text) {
    bytes += Buffer.byteLength(char);
    if (bytes > MAX_ANSWER_BYTES) break;
    delivered += char;
  }
  return `${delivered}\n\n[The answer has ${String(total)} bytes; only the first ${String(MAX_ANSWER_BYTES)} are shown. Ask for less, or write the output to a file and read it in parts.]`;
}

/** A tool answer of `value`, as plain text (`plainText`), cut at `MAX_ANSWER_BYTES`. */
export function answer(value: unknown, isError = false): ToolAnswer {
  const text = cut(plainText(value));
  return { content: [{ type: "text", text }], ...(isError ? { isError } : {}) };
}
