import { z } from "zod";
import { ALL_TOOLS } from "./all-tools.ts";
import { OTHER_TOOLS } from "./group-tools.ts";
import type { Label } from "./types.ts";

/** The console has a page with this id that shows the sections of a prompt as one text. */
export const WHOLE_PROMPT_ID = "full";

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
  id: partId.refine((id) => id !== WHOLE_PROMPT_ID, {
    error: `The console uses the id "${WHOLE_PROMPT_ID}" itself.`,
  }),
  title: label,
  text,
  /** When the agent reads the section, for a section that the app's code can leave out. */
  condition: label.optional(),
  /** The `{{name}}` of the other texts that the app's code replaces with this section, with `before` in front of it. */
  insertedAs: z
    .strictObject({
      name: z.string().regex(/^\w{1,100}$/),
      before: z.string().max(100).default(""),
    })
    .optional(),
});

const prompt = namedList(section, 50, ({ id }) => id).refine(
  (sections) => sections.length > 0,
  { error: "The prompt has no section." },
);

const tool = z
  .strictObject({
    name: partId,
    description: text.optional(),
    /** What the console says about a tool whose description someone else writes, such as a tool of a model provider. */
    about: label.optional(),
    /** Whether the console has no switch for the tool, because the app cannot leave it out. */
    alwaysOn: z.boolean().default(false),
    /** The JSON Schema of the input. The console shows its parameters. */
    input: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    ({ description, about }) =>
      (description === undefined) !== (about === undefined),
    {
      error:
        "Give the tool a description, or `about` when someone else writes its description.",
      path: ["description"],
    },
  );

const toolGroup = z.strictObject({
  id: partId.refine((id) => id !== ALL_TOOLS.id && id !== OTHER_TOOLS.id, {
    error: "The console uses this id itself.",
  }),
  name: label,
  tools: z.array(partId).min(1).max(200),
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
export const agentDefinition = z
  .strictObject({
    name: label,
    app: label.optional(),
    purpose: label.optional(),
    /** When the agent runs. */
    runs: label.optional(),
    /** Whether it only does one small job, so that the console lists it apart. */
    isHelper: z.boolean().default(false),
    model: choice,
    effort: choice.optional(),
    prompt,
    tools: namedList(tool, 200, ({ name }) => name).default([]),
    toolGroups: namedList(toolGroup, 50, ({ id }) => id).default([]),
    skills: namedList(skill, 100, ({ name }) => name).default([]),
    subagents: namedList(subagent, 30, ({ id }) => id).default([]),
  })
  .superRefine(({ tools, toolGroups }, context) => {
    const left = new Set(tools.map(({ name }) => name));
    toolGroups.forEach((group, groupIndex) => {
      group.tools.forEach((name, index) => {
        if (left.delete(name)) return;
        context.addIssue({
          code: "custom",
          message: `"${name}" is not one of the tools, or it is in two groups.`,
          path: ["toolGroups", groupIndex, "tools", index],
        });
      });
    });
  });

export type AgentDefinition = z.output<typeof agentDefinition>;
