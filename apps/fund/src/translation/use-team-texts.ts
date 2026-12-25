import { useLocale } from "@tuja/i18n/use-locale";
import { useEffect, useSyncExternalStore } from "react";
import {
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

function shown(
  entries: ReadonlyMap<string, Entry>,
  seed: Readonly<Record<string, string>>,
  text: string,
): TeamTextShown {
  const entry = entries.get(text);
  if (entry?.state === "translated") {
    return { text: entry.text, translating: false };
  }
  if (Object.hasOwn(seed, text))
    return { text: seed[text], translating: false };
  return { text, translating: entry?.state === "translating" };
}

/**
 * Each text that the team wrote, as the investor reads it: in Chinese on a
 * Chinese page, as Haiku translated it, and as written on an English page.
 * Only for the team's own words, never for the investor's or the server's.
 */
export function useTeamTexts(texts: readonly string[]): TeamTextShown[] {
  const translate = useLocale() === "zh";
  const entries = useSyncExternalStore(subscribe, getEntries, () => NO_ENTRIES);
  const seed = useTeamTextSeed();
  const key = texts.filter((text) => !Object.hasOwn(seed, text)).join("\u0000");
  useEffect(() => {
    if (translate && key !== "") requestTranslations(key.split("\u0000"));
  }, [translate, key]);
  return texts.map((text) =>
    translate ? shown(entries, seed, text) : { text, translating: false },
  );
}

/**
 * One text, as `useTeamTexts` shows it. A text that is not the team's own words
 * (`isTeams` is false) stays as it is.
 */
export function useTeamText(text: string, isTeams = true): TeamTextShown {
  const texts = isTeams && text !== "" ? [text] : [];
  return useTeamTexts(texts).at(0) ?? { text, translating: false };
}
