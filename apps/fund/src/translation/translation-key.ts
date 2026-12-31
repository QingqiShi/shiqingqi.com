import { createHash } from "node:crypto";

export const TRANSLATION_MODEL_ID = "claude-haiku-5-5";

/** Raise it when the instructions or the checks on an answer change, so that every text is translated again with them. */
const PROMPT_VERSION = 3;

/** The same for the parts of a map. */
const MAP_PROMPT_VERSION = 1;

/** The key under which the translation of `text` is kept. */
export function translationKey(text: string): string {
  return createHash("sha256")
    .update(`${TRANSLATION_MODEL_ID}\n${String(PROMPT_VERSION)}\n${text}`)
    .digest("hex");
}

/** The key of a text that is part of a view's map (`translateMapTexts`). The same words elsewhere have another translation. */
export function mapTextKey(text: string): string {
  return createHash("sha256")
    .update(
      `${TRANSLATION_MODEL_ID}\nmap ${String(MAP_PROMPT_VERSION)}\n${text}`,
    )
    .digest("hex");
}
