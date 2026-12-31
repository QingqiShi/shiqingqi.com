import type { Label } from "@tuja/agent-harness/types";
import { z } from "zod";
import { WHOLE_PROMPT } from "#src/console/page-titles.ts";

const MAX_TEXT = 50_000;

/** It is a part of URLs and of the keys of the values, so it holds no slash. */
export const partId = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9_.:-]{0,99}$/);

const text = z.string().trim().min(1).max(MAX_TEXT);
const shortText = z.string().trim().min(1).max(300);

/** Words that only the console shows: one text for every language, or one for each. */
const label = z
  .union([shortText, z.object({ en: shortText, zh: shortText })])
  .transform((value): Label =>
    typeof value === "string" ? { en: value, zh: value } : value,
  );

const choice = z
  .strictObject({
    options: z.array(z.string().min(1).max(100)).min(1).max(50),
    default: z.string(),
  })
  .refine((value) => value.options.includes(value.default), {
    error: "The default is not one of the options.",
    path: ["default"],
  });

/** A list whose items each have a name of their own. */
function namedList<T extends z.ZodType>(
  item: T,
  max: number,
  nameOf: (value: z.output<T>) => string,
) {
  return z
    .array(item)
    .max(max)
    .refine((items) => new Set(items.map(nameOf)).size === items.length, {
      error: "Two items have the same name.",
    });
}

const section = z.strictObject({
  id: partId.refine((id) => id !== WHOLE_PROMPT.id, {
    error: `The console uses the id "${WHOLE_PROMPT.id}" itself.`,
  }),
  title: label,
  text,
});

const prompt = namedList(section, 50, ({ id }) => id).refine(
  (sections) => sections.length > 0,
  { error: "The prompt has no section." },
);

const tool = z.strictObject({
  name: partId,
  description: text,
  /** The JSON Schema of the input. The console shows its parameters. */
  input: z.record(z.string(), z.unknown()).optional(),
});

const skill = z.strictObject({
  name: partId,
  description: text,
  body: text,
});

const subagent = z.strictObject({
  id: partId,
  name: label,
  description: text.optional(),
  model: choice,
  effort: choice.optional(),
  prompt,
  tools: z.array(partId).max(200).default([]),
});

/** What an app sends to register an agent: its parts, each with the words that apply until someone edits them. */
export const agentDefinition = z.strictObject({
  name: label,
  app: label.optional(),
  purpose: label.optional(),
  model: choice,
  effort: choice.optional(),
  prompt,
  tools: namedList(tool, 200, ({ name }) => name).default([]),
  skills: namedList(skill, 100, ({ name }) => name).default([]),
  subagents: namedList(subagent, 30, ({ id }) => id).default([]),
});

export type AgentDefinition = z.output<typeof agentDefinition>;
