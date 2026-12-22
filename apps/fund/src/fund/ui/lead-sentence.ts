import { plainText } from "./plain-text.ts";

/** How much text a lead needs to say something on its own, in the width of Latin letters. */
const ENOUGH = 24;

const SENTENCE_END =
  /[。！？…]+[”」』）"]*|[.!?]+["”’)]*(?=\s+["“‘(]?[\p{Lu}\p{N}\p{Script=Han}$£€])/gu;
/** A full stop after one of these ends a short form, not a sentence. */
const SHORT_FORM =
  /(?:^|[\s(])(?:(?:\p{L}\.)*\p{Lu}|e\.g|i\.e|vs|cf|approx|est|Inc|Corp|Co|Ltd|No|Mr|Ms|Dr|St)\.$/u;

const HEADING_LINE = /^(?:#{1,6}\s.*|\*\*[^*]+\*\*[:：]?)$/;
const BLOCK_BREAK = /\n\s*\n|\n(?=\s*(?:[-*+]|\d+[.)])\s)|\n(?=#)/;

function widthOf(text: string): number {
  let width = 0;
  for (const letter of text) width += /\p{Script=Han}/u.test(letter) ? 2 : 1;
  return width;
}

/** The first paragraph or list item that is not a heading, as plain text. */
function firstParagraph(markdown: string): string {
  const paragraphs = markdown
    .split(BLOCK_BREAK)
    .map((block) =>
      plainText(
        block
          .split("\n")
          .filter((line) => !HEADING_LINE.test(line.trim()))
          .join("\n"),
      ),
    )
    .filter((block) => block !== "" && !block.startsWith("|"));
  return paragraphs.at(0) ?? plainText(markdown);
}

/** The opening of a markdown text: its first sentence, and the next ones while the opening is narrower than `enough`. */
export function leadSentence(markdown: string, enough = ENOUGH): string {
  const paragraph = firstParagraph(markdown);
  for (const end of paragraph.matchAll(SENTENCE_END)) {
    const lead = paragraph.slice(0, end.index + end[0].length);
    if (widthOf(lead) >= enough && !SHORT_FORM.test(lead)) return lead;
  }
  return paragraph;
}
