import type { LanguageModel } from "ai";

/** A model and the id that is stored with its results. */
export interface AssistantModel {
  id: string;
  model: LanguageModel;
}
