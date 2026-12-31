import type { AgentDefinition } from "@tuja/agent-harness/agent-definition";
import { ALL_TOOLS } from "@tuja/agent-harness/all-tools";
import { describeParts } from "@tuja/agent-harness/describe-parts";
import { groupTools } from "@tuja/agent-harness/group-tools";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { AgentHarness, HarnessValues } from "@tuja/agent-harness/types";

type Choice = AgentDefinition["model"];
type Sections = AgentDefinition["prompt"];
type Tool = AgentDefinition["tools"][number];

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
      condition: section.condition,
      insertedAs: section.insertedAs,
    }));
  const toolOf = ({ name, description, about, alwaysOn, input }: Tool) => {
    const part = about
      ? { ...describeParts.givenTool(name, about), input }
      : describeParts.ownTool(name, input);
    if (description !== undefined) textOf(part.description.key, description);
    return {
      ...part,
      enabledKey: alwaysOn ? undefined : harnessKeys.toolEnabled(name),
    };
  };

  const { name, app, purpose, runs, isHelper, model, effort, toolGroups } =
    definition;
  const tools = definition.tools.map(toolOf);
  const harness: AgentHarness = {
    id,
    name,
    app: app ?? { en: "", zh: "" },
    purpose,
    runs,
    isHelper,
    model: choiceOf(harnessKeys.model, model),
    effort: effort && choiceOf(harnessKeys.effort, effort),
    prompt: promptOf(definition.prompt, harnessKeys.prompt),
    tools:
      toolGroups.length === 0 && tools.length > 0
        ? [{ ...ALL_TOOLS, tools }]
        : groupTools(tools, toolGroups),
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
