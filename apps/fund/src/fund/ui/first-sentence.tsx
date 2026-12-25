"use client";

import { TeamTextSwap } from "#src/translation/team-text.tsx";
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
  lines,
}: NonNullable<TextOpening["untranslated"]> & { lines?: number }) {
  const shown = useTeamText(text);
  return (
    <TeamTextSwap
      text={leadSentence(shown.text, enough)}
      translating={shown.translating}
      lines={lines}
    />
  );
}

/** The opening of a text that the team wrote. It stands alone in its block. */
export function FirstSentence({
  of,
  lines,
}: {
  of: TextOpening;
  /** The most lines it shows. */
  lines?: number;
}) {
  return of.untranslated === null ? (
    <TeamTextSwap text={of.sentence} translating={false} lines={lines} />
  ) : (
    <TranslatedOpening {...of.untranslated} lines={lines} />
  );
}
