import { agentDefinition } from "@tuja/agent-harness/agent-definition";
import { harnessOfDefinition } from "#src/integration/harness-of-definition.ts";

/** A made-up agent for the picture on the home page. */
export const sampleAgent = harnessOfDefinition(
  "sample",
  agentDefinition.parse({
    name: { en: "Support assistant", zh: "客服助手" },
    model: {
      options: ["claude-sonnet-5-6", "claude-opus-5-6"],
      default: "claude-sonnet-5-6",
    },
    prompt: ["role", "orders", "refunds", "tone"].map((id) => ({
      id,
      title: id,
      text: id,
    })),
    tools: ["find_order", "refund", "track_parcel"].map((name) => ({
      name,
      description: name,
    })),
    skills: ["returns", "complaints"].map((name) => ({
      name,
      description: name,
      body: name,
    })),
    subagents: [
      {
        id: "translator",
        name: "Translator",
        model: { options: ["claude-haiku-5-5"], default: "claude-haiku-5-5" },
        prompt: [{ id: "role", title: "Role", text: "Translate." }],
      },
    ],
  }),
);
