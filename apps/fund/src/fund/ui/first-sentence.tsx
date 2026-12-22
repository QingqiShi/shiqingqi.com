"use client";

import { useTeamText } from "#src/translation/use-team-texts.ts";
import { leadSentence } from "./lead-sentence.ts";

/** The opening of a text that the team wrote, as the server took it from the text or from its kept translation. */
export interface TextOpening {
  sentence: string;
  /** The whole text, while its translation still has to be made; the opening is then the translation's. */
  untranslated: { text: string; enough?: number } | null;
}

function TranslatedOpening({
  text,
  enough,
}: NonNullable<TextOpening["untranslated"]>) {
  return leadSentence(useTeamText(text).text, enough);
}

export function FirstSentence({ of }: { of: TextOpening }) {
  return of.untranslated === null ? (
    of.sentence
  ) : (
    <TranslatedOpening {...of.untranslated} />
  );
}
