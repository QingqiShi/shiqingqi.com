import type { SupportedLocale } from "@tuja/i18n/types";

const ELLIPSIS = "…";

/**
 * Shortens a description to `cap` characters for the page and social
 * metadata, so that no search result or link preview cuts it mid-word. It ends
 * on a whole word and adds an ellipsis. It finds the words with
 * `Intl.Segmenter` for the locale, which also works for Chinese. When no word
 * ends within the cap, it cuts at a grapheme instead. A text that already fits
 * comes back unchanged, with its final punctuation. A null or undefined text
 * returns `undefined`.
 */
export function truncateMetadataDescription(
  text: string | null | undefined,
  locale: SupportedLocale,
  cap: number,
): string | undefined {
  if (text == null) return undefined;
  if (text.length <= cap) return text;

  const budget = cap - ELLIPSIS.length;

  let consumed = 0;
  let lastWordEnd = 0;
  for (const { segment, isWordLike } of new Intl.Segmenter(locale, {
    granularity: "word",
  }).segment(text)) {
    if (consumed + segment.length > budget) break;
    consumed += segment.length;
    if (isWordLike) lastWordEnd = consumed;
  }

  if (lastWordEnd > 0) {
    return text.slice(0, lastWordEnd) + ELLIPSIS;
  }

  // Pathological input (e.g. one giant token with no word boundaries):
  // grapheme-cut to the budget so we never split a surrogate pair.
  let graphemeEnd = 0;
  for (const { segment } of new Intl.Segmenter(locale, {
    granularity: "grapheme",
  }).segment(text)) {
    if (graphemeEnd + segment.length > budget) break;
    graphemeEnd += segment.length;
  }
  return text.slice(0, graphemeEnd) + ELLIPSIS;
}
