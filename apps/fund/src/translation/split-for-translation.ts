/** The most characters sent to the model in one call. A longer text is translated in parts, so that no answer reaches the model's output limit. */
export const PART_LENGTH = 6000;

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^#{1,6}\s[^\n]*$/;

/**
 * Splits markdown into parts of at most `PART_LENGTH` characters, between
 * paragraphs and never inside a code block, so that each part translates on
 * its own and the parts join back with a blank line. A single paragraph
 * longer than that stays whole.
 */
export function splitForTranslation(text: string): string[] {
  if (text.length <= PART_LENGTH) return [text];
  const blocks: string[] = [];
  let block: string[] = [];
  let inFence = false;
  for (const line of text.split("\n")) {
    if (FENCE.test(line)) inFence = !inFence;
    if (!inFence && line.trim() === "" && block.length > 0) {
      blocks.push(block.join("\n"));
      block = [];
      continue;
    }
    if (line.trim() !== "" || block.length > 0) block.push(line);
  }
  if (block.length > 0) blocks.push(block.join("\n"));

  // A heading stays with the block under it: a part that started without
  // its heading would get one that the model made up.
  const units: string[] = [];
  let heading = "";
  for (const next of blocks) {
    const joined = heading === "" ? next : `${heading}\n\n${next}`;
    if (HEADING.test(next)) {
      heading = joined;
      continue;
    }
    units.push(joined);
    heading = "";
  }
  if (heading !== "") units.push(heading);

  const parts: string[] = [];
  let part = "";
  for (const next of units) {
    if (part !== "" && part.length + 2 + next.length > PART_LENGTH) {
      parts.push(part);
      part = next;
    } else {
      part = part === "" ? next : `${part}\n\n${next}`;
    }
  }
  if (part !== "") parts.push(part);
  return parts;
}

const HAN = /\p{Script=Han}/u;

export function containsChinese(text: string): boolean {
  return HAN.test(text);
}

const CODE = /```[\s\S]*?```|`[^`]*`/g;

/** Eight words in a row, which is longer than a name or a term that a translation keeps in English. */
const ENGLISH_SENTENCE = /(?:[A-Za-z][A-Za-z'’-]*[,;:]? ){7}[A-Za-z]/;

/** Whether a translation into Chinese still has an English sentence outside its code. */
export function hasEnglishSentence(text: string): boolean {
  return ENGLISH_SENTENCE.test(text.replace(CODE, ""));
}

/** A word of English prose: two letters or more, not all capitals, so that tickers such as `AAPL` and terms such as `FY26` do not count. */
const PROSE_WORD = /\b(?![A-Z0-9]+\b)[A-Za-z][a-z]+\b/g;

/**
 * Whether the text has no English prose to translate. A Chinese text with a
 * ticker or two needs none; a Chinese heading over an English paragraph,
 * as the server writes around an agent's reason, still does.
 */
export function needsNoTranslation(text: string): boolean {
  const words = text.match(PROSE_WORD)?.length ?? 0;
  return HAN.test(text) ? words < 2 : words === 0;
}
