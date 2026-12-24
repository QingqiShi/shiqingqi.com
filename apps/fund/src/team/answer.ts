import { plainText } from "./plain-text.ts";

/**
 * The longest tool answer an agent gets, in UTF-8 bytes. A longer answer is
 * cut, and a note says so. The limit is below the agent process's own: it
 * gives an agent a file path instead of an answer of more than about 25,000
 * tokens or 50 kB.
 */
export const MAX_ANSWER_BYTES = 40_000;

/**
 * The longest answer of a tool that reads the fund's records, in UTF-8
 * bytes. The portfolio manager needs its cases whole to compare them. The
 * agent process lets a tool raise its own limit with `LONG_ANSWER_META`.
 */
export const MAX_RECORDS_BYTES = 200_000;

/** The `_meta` of a tool whose answers can have up to `MAX_RECORDS_BYTES`. */
export const LONG_ANSWER_META = {
  "anthropic/maxResultSizeChars": MAX_RECORDS_BYTES + 1_000,
};

/** What a tool gives back to an agent. */
export type ToolAnswer = {
  content: (
    | { type: "text"; text: string }
    | { type: "image"; data: string; mimeType: string }
  )[];
  isError?: boolean;
};

function cut(text: string, limit: number): string {
  const total = Buffer.byteLength(text);
  if (total <= limit) return text;
  let bytes = 0;
  let delivered = "";
  for (const char of text) {
    bytes += Buffer.byteLength(char);
    if (bytes > limit) break;
    delivered += char;
  }
  return `${delivered}\n\n[The answer has ${String(total)} bytes; only the first ${String(limit)} are shown. Ask for less, or write the output to a file and read it in parts.]`;
}

/** Makes a tool answer from `value`: plain text (`plainText`), cut at `limit`. */
export function answer(
  value: unknown,
  isError = false,
  limit = MAX_ANSWER_BYTES,
): ToolAnswer {
  const text = cut(plainText(value), limit);
  return { content: [{ type: "text", text }], ...(isError ? { isError } : {}) };
}
