import { claudeModelId } from "@tuja/server-clients/claude-model-id";
import { getAnthropicProvider } from "@tuja/server-clients/get-anthropic-provider";
import type { LanguageModel } from "ai";
import "server-only";

const MODEL_ID = claudeModelId("claude-sonnet-5-6");

let model: LanguageModel | null = null;

export function getAnthropicModel(): LanguageModel {
  if (!model) {
    model = getAnthropicProvider().chat(MODEL_ID);
  }
  return model;
}
