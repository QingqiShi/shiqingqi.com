import { CONCLUSION_MAX_CHARACTERS } from "../runner/runner-tool-inputs.ts";
import { ServerError, requireText } from "../server-error.ts";

/** The conclusion of a case without its surrounding blanks. Throws when it is empty or too long for one sentence. */
export function readConclusion(value: string): string {
  const conclusion = requireText(value, "conclusion");
  if (conclusion.length > CONCLUSION_MAX_CHARACTERS) {
    throw new ServerError(
      400,
      "conclusion_too_long",
      `The conclusion is one plain sentence of at most ${String(CONCLUSION_MAX_CHARACTERS)} characters: this one has ${String(conclusion.length)}.`,
    );
  }
  return conclusion;
}
