import { describeParts } from "@tuja/agent-harness/describe-parts";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { AgentHarness, HarnessValues } from "@tuja/agent-harness/types";
import type { AgentDefinition } from "./agent-definition.ts";
import { ALL_TOOLS } from "./all-tools.ts";

type Choice = AgentDefinition["model"];
type Sections = AgentDefinition["prompt"];

/** Splits a definition into the parts that the app decides, and the values that the user can edit from then on. */
export function harnessOfDefinition(
  id: string,
  definition: AgentDefinition,
): { harness: AgentHarness; initialValues: HarnessValues } {
  const values = new Map<string, string>();

  const choiceOf = (key: string, { options, default: first }: Choice) => {
    values.set(key, first);
    return { key, options };
  };
  const textOf = (key: string, text: string) => {
    values.set(key, text);
    return { key };
  };
  const promptOf = (sections: Sections, keyOf: (section: string) => string) =>
    sections.map((section) => ({
      ...textOf(keyOf(section.id), section.text),
      title: section.title,
    }));

  const { name, app, purpose, model, effort } = definition;
  const harness: AgentHarness = {
    id,
    name,
    app: app ?? { en: "", zh: "" },
    purpose,
    model: choiceOf(harnessKeys.model, model),
    effort: effort && choiceOf(harnessKeys.effort, effort),
    prompt: promptOf(definition.prompt, harnessKeys.prompt),
    tools:
      definition.tools.length === 0
        ? []
        : [
            {
              ...ALL_TOOLS,
              tools: definition.tools.map((tool) => {
                const part = describeParts.ownTool(tool.name, tool.input);
                textOf(part.description.key, tool.description);
                return part;
              }),
            },
          ],
    skills: definition.skills.map((skill) => {
      const part = describeParts.skill(skill.name);
      textOf(part.description.key, skill.description);
      textOf(part.body.key, skill.body);
      return part;
    }),
    subagents: definition.subagents.map((subagent) => ({
      id: subagent.id,
      name: subagent.name,
      model: choiceOf(harnessKeys.subagentModel(subagent.id), subagent.model),
      effort:
        subagent.effort &&
        choiceOf(harnessKeys.subagentEffort(subagent.id), subagent.effort),
      description:
        subagent.description === undefined
          ? undefined
          : textOf(
              harnessKeys.subagentDescription(subagent.id),
              subagent.description,
            ),
      prompt: promptOf(subagent.prompt, (section) =>
        harnessKeys.subagentPrompt(subagent.id, section),
      ),
      tools: subagent.tools,
    })),
  };
  return { harness, initialValues: Object.fromEntries(values) };
}
