import type { SupportedLocale } from "@tuja/i18n/types";
import "server-only";
import {
  loadTeamTextSeed,
  textsToTranslate,
} from "#src/translation/load-team-text-seed.ts";
import type { SessionClosing } from "../message-log/session-closing.ts";
import type { TextOpening } from "../ui/first-sentence.tsx";
import { leadSentence } from "../ui/lead-sentence.ts";
import type { ClosingOpening } from "../ui/session-closing-text.tsx";

/** A page has room for two short sentences of the text that it is about. */
export const PAGE_LEAD = 80;

/**
 * What `loadTeamTextSeed` returns for `shown`, and the opening of each text
 * in `opened`, of which the page shows no more. `enough` is `leadSentence`'s.
 * The whole of an opened text goes to the page only while its translation
 * still has to be made.
 */
export async function loadOpenings(
  locale: SupportedLocale,
  {
    opened,
    shown = [],
    enough,
  }: { opened: readonly string[]; shown?: unknown; enough?: number },
): Promise<{
  seed: Record<string, string>;
  openingOf: (text: string) => TextOpening;
}> {
  const kept = await loadTeamTextSeed(locale, [opened, shown]);
  const whole = textsToTranslate(shown);
  return {
    seed: Object.fromEntries(
      Object.entries(kept).filter(([text]) => whole.has(text)),
    ),
    openingOf: (text) => ({
      sentence: leadSentence(
        Object.hasOwn(kept, text) ? kept[text] : text,
        enough,
      ),
      untranslated:
        locale === "zh" &&
        !Object.hasOwn(kept, text) &&
        textsToTranslate(text).size > 0
          ? { text, enough }
          : null,
    }),
  };
}

/** The text of how a session ended, for `loadOpenings`. */
export function closingTexts(closings: readonly SessionClosing[]): string[] {
  return closings.flatMap((closing) =>
    closing?.kind === "text" ? [closing.text] : [],
  );
}

export function closingOpening(
  closing: SessionClosing,
  openingOf: (text: string) => TextOpening,
): ClosingOpening {
  return closing?.kind === "text"
    ? { kind: "text", opening: openingOf(closing.text) }
    : closing;
}
