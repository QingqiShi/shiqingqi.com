import type { z } from "zod";
import type { agentDefinition } from "./agent-definition.ts";
import { ALL_TOOLS } from "./all-tools.ts";
import { OTHER_TOOLS } from "./group-tools.ts";
import type {
  AgentHarness,
  HarnessChoice,
  HarnessTool,
  HarnessValues,
  PromptSection,
} from "./types.ts";
import { valueOf } from "./value-of.ts";

/** What an app sends to the Agents app to register an agent: the parts of the agent, each with its default value. */
export function definitionOf(
  harness: AgentHarness,
  values: HarnessValues,
): z.input<typeof agentDefinition> {
  const textOf = ({ key }: { key: string }) => valueOf(values, key);
  const choice = ({ key, options }: HarnessChoice) => ({
    options: [...options],
    default: options.length === 1 ? options[0] : valueOf(values, key),
  });
  const prompt = (sections: readonly PromptSection[]) =>
    sections.map((section) => ({
      id: section.key.slice(section.key.lastIndexOf("/") + 1),
      title: section.title,
      text: textOf(section),
      condition: section.condition,
      insertedAs: section.insertedAs,
    }));
  const tool = ({ name, description, enabledKey, input }: HarnessTool) => ({
    name,
    ...(description.fixed
      ? { about: description.fixed }
      : { description: textOf(description) }),
    alwaysOn: enabledKey === undefined,
    input,
  });

  return {
    name: harness.name,
    app: harness.app,
    purpose: harness.purpose,
    runs: harness.runs,
    isHelper: harness.isHelper,
    model: choice(harness.model),
    effort: harness.effort && choice(harness.effort),
    prompt: prompt(harness.prompt),
    tools: harness.tools.flatMap((group) => group.tools).map(tool),
    toolGroups: harness.tools
      .filter(({ id }) => id !== ALL_TOOLS.id && id !== OTHER_TOOLS.id)
      .map(({ id, name, tools }) => ({
        id,
        name,
        tools: tools.map((each) => each.name),
      })),
    skills: harness.skills.map(({ name, description, body }) => ({
      name,
      description: textOf(description),
      body: textOf(body),
    })),
    subagents: harness.subagents.map((subagent) => ({
      id: subagent.id,
      name: subagent.name,
      description: subagent.description && textOf(subagent.description),
      model: choice(subagent.model),
      effort: subagent.effort && choice(subagent.effort),
      prompt: prompt(subagent.prompt),
      tools: [...subagent.tools],
    })),
  };
}
