import type { Label } from "@tuja/agent-harness/types";

/** The pages of an agent, by their segment in the URL. */
export const PART_NAMES = {
  model: { en: "Model", zh: "模型" },
  prompt: { en: "System prompt", zh: "系统提示词" },
  tools: { en: "Tools", zh: "工具" },
  skills: { en: "Skills", zh: "技能" },
  subagents: { en: "Sub-agents", zh: "子智能体" },
} satisfies Record<string, Label>;

export type PartPage = keyof typeof PART_NAMES;
