import {
  useTeamTexts,
  type TeamTextShown,
} from "#src/translation/use-team-texts.ts";
import type { ReasoningStep } from "../decisions/decisions-schema.ts";

/** The text with its figures kept on one line, such as `10–12%`. */
const unbroken = (text: string) =>
  text.replaceAll(/(?<=\d)([–-])(?=\d)/g, "\u2060$1\u2060");

/** Who does a step or where it happens, with its figure, such as `Bonds · 5.0%`; null for a step that has neither. */
export function useAreaText({
  area,
  figure,
}: Pick<ReasoningStep, "area" | "figure">): TeamTextShown | null {
  const parts = useTeamTexts([area, figure].filter((text) => text !== null));
  return parts.length === 0
    ? null
    : {
        text: parts.map(({ text }) => unbroken(text)).join(" · "),
        translating: parts.some(({ translating }) => translating),
      };
}
