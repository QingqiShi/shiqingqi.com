import { plainText } from "./plain-text.ts";

/**
 * The longest tool answer an agent gets, in UTF-8 bytes. A longer answer is
 * cut, and a note says so. The limit is below the agent process's own: it
 * gives an agent a file path instead of an answer of more than about 25,000
 * tokens or 50 kB.
 */
export const MAX_ANSWER_BYTES = 40_000;

/** What a tool gives back to an agent. */
export type ToolAnswer = {
  content: (
    | { type: "text"; text: string }
    | { type: "image"; data: string; mimeType: string }
  )[];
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

/** Makes a tool answer from `value`: plain text (`plainText`), cut at `MAX_ANSWER_BYTES`. */
export function answer(value: unknown, isError = false): ToolAnswer {
  const text = cut(plainText(value));
  return { content: [{ type: "text", text }], ...(isError ? { isError } : {}) };
}
