import { getAnthropicProvider } from "@tuja/server-clients/get-anthropic-provider";
import type { LanguageModel } from "ai";
import "server-only";
import { TRANSLATION_MODEL_ID } from "./translate-team-texts.ts";

let model: LanguageModel | null = null;

/** The model that translates the team's text, or null when `ANTHROPIC_API_KEY` is not set. */
export function getTranslationModel(): LanguageModel | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  model ??= getAnthropicProvider().chat(TRANSLATION_MODEL_ID);
  return model;
}
