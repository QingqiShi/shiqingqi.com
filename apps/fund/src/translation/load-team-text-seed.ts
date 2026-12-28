import type { SupportedLocale } from "@tuja/i18n/types";
import "server-only";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { needsNoTranslation } from "./split-for-translation.ts";
import { hasWords } from "./translate-map-texts.ts";
import {
  mapTextKey,
  readStored,
  translationKey,
} from "./translate-team-texts.ts";

/** Each string in `value` that a page in Chinese translates. */
export function textsToTranslate(value: unknown): Set<string> {
  const texts = new Set<string>();
  collectStrings(value, texts);
  return texts;
}

function collectStrings(value: unknown, into: Set<string>) {
  if (typeof value === "string") {
    if (!needsNoTranslation(value)) into.add(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, into);
  } else if (value !== null && typeof value === "object") {
    if (value instanceof Date) return;
    for (const item of Object.values(value)) collectStrings(item, into);
  }
}

/**
 * The kept Chinese translation of each string in what a page loaded, for
 * `TeamTextSeed`, so that the page shows the team's words in Chinese from
 * its first paint. It only reads what earlier translations kept, and never
 * calls the model. A string that no one asked to translate has no
 * translation, so the investor's own words are never in it.
 */
export async function loadTeamTextSeed(
  locale: SupportedLocale,
  loaded: unknown,
): Promise<Record<string, string>> {
  if (locale !== "zh") return {};
  const texts = textsToTranslate(loaded);
  if (texts.size === 0) return {};
  return storedOf(texts, translationKey);
}

/** The kept translation of each of `texts`, whose key `keyFor` gives. */
async function storedOf(
  texts: Iterable<string>,
  keyFor: (text: string) => string,
): Promise<Record<string, string>> {
  const textOf = new Map([...texts].map((text) => [keyFor(text), text]));
  const stored = await readStored(getFundDb(), fundBlobStore(), [
    ...textOf.keys(),
  ]);
  const seed: Record<string, string> = {};
  for (const [key, translated] of stored) {
    const text = textOf.get(key);
    if (text !== undefined) seed[text] = translated;
  }
  return seed;
}

/** What `loadTeamTextSeed` gives, for the parts of a view's map and for `MapTextSeed`. */
export async function loadMapTextSeed(
  locale: SupportedLocale,
  texts: readonly string[],
): Promise<Record<string, string>> {
  if (locale !== "zh") return {};
  return {
    ...Object.fromEntries(
      texts.filter((text) => !hasWords(text)).map((text) => [text, text]),
    ),
    ...(await storedOf(texts.filter(hasWords), mapTextKey)),
  };
}
