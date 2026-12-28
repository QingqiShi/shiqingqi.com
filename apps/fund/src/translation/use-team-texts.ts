import { useLocale } from "@tuja/i18n/use-locale";
import { useEffect, useSyncExternalStore } from "react";
import { useMapTexts } from "./map-text-seed.tsx";
import {
  entryKey,
  getEntries,
  requestTranslations,
  subscribe,
  type Entry,
} from "./request-translations.ts";
import { useTeamTextSeed } from "./team-text-seed.tsx";

export interface TeamTextShown {
  /** The translation in Chinese, or the team's own words until it arrives or when it fails. */
  text: string;
  /** The translation is on its way. */
  translating: boolean;
}

const NO_ENTRIES: ReadonlyMap<string, Entry> = new Map();

/**
 * Each text that the team wrote, as the investor reads it: in Chinese on a
 * Chinese page, as Haiku translated it, and as written on an English page.
 * Only for the team's own words, never for the investor's or the server's.
 */
export function useTeamTexts(texts: readonly string[]): TeamTextShown[] {
  const translate = useLocale() === "zh";
  const entries = useSyncExternalStore(subscribe, getEntries, () => NO_ENTRIES);
  const pageSeed = useTeamTextSeed();
  const map = useMapTexts();
  const placeOf = (text: string) =>
    map?.texts.has(text) === true
      ? { mapOf: map.view, seed: map.translations }
      : { mapOf: null, seed: pageSeed };
  const missing = JSON.stringify(
    texts.flatMap((text) => {
      const { mapOf, seed } = placeOf(text);
      return Object.hasOwn(seed, text) ? [] : [{ text, mapOf }];
    }),
  );
  useEffect(() => {
    if (!translate || missing === "[]") return;
    requestTranslations(
      JSON.parse(missing) as { text: string; mapOf: string | null }[],
    );
  }, [translate, missing]);
  return texts.map((text) => {
    if (!translate) return { text, translating: false };
    const { mapOf, seed } = placeOf(text);
    const entry = entries.get(entryKey(text, mapOf));
    if (entry?.state === "translated") {
      return { text: entry.text, translating: false };
    }
    if (Object.hasOwn(seed, text)) {
      return { text: seed[text], translating: false };
    }
    return { text, translating: entry?.state === "translating" };
  });
}

/**
 * One text, as `useTeamTexts` shows it. A text that is not the team's own words
 * (`isTeams` is false) stays as it is.
 */
export function useTeamText(text: string, isTeams = true): TeamTextShown {
  const texts = isTeams && text !== "" ? [text] : [];
  return useTeamTexts(texts).at(0) ?? { text, translating: false };
}
