import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type {
  AgentHarness,
  HarnessValues,
  PromptSection,
} from "@tuja/agent-harness/types";
import {
  enabledSkills,
  isEnabled,
  valueOf,
} from "@tuja/agent-harness/value-of";

/** The sections as one text, without those that only the app's code can put in and those that the user emptied. */
function promptNow(values: HarnessValues, sections: readonly PromptSection[]) {
  return sections
    .filter(({ condition, insertedAs }) => !condition && !insertedAs)
    .map(({ key }) => valueOf(values, key).trim())
    .filter((text) => text !== "")
    .join("\n\n");
}

/** What the server of an app reads before it runs an agent: the words and settings that apply now, without the parts that the user turned off. `values` holds all of them by key, for an app whose code puts the prompt together itself. */
export function agentAnswer(harness: AgentHarness, values: HarnessValues) {
  const allTools = harness.tools.flatMap((group) => group.tools);
  const alwaysOn = new Set(
    allTools.flatMap(({ name, enabledKey }) => (enabledKey ? [] : [name])),
  );
  const isOn = (name: string) =>
    alwaysOn.has(name) || isEnabled(values, harnessKeys.toolEnabled(name));
  const tools = allTools.filter(({ name }) => isOn(name));
  return {
    id: harness.id,
    model: valueOf(values, harness.model.key),
    effort: harness.effort && valueOf(values, harness.effort.key),
    prompt: promptNow(values, harness.prompt),
    tools: tools.map(({ name, description }) => ({
      name,
      description: description.fixed
        ? undefined
        : valueOf(values, description.key),
    })),
    skills: enabledSkills(
      harness.skills.map(({ name }) => name),
      values,
    ).map(({ name, description, text }) => ({ name, description, body: text })),
    subagents: harness.subagents.map((subagent) => ({
      id: subagent.id,
      model: valueOf(values, subagent.model.key),
      effort: subagent.effort && valueOf(values, subagent.effort.key),
      description:
        subagent.description && valueOf(values, subagent.description.key),
      prompt: promptNow(values, subagent.prompt),
      // A tool that the user turned off is off for the sub-agents too.
      tools: subagent.tools.filter(isOn),
    })),
    values,
  };
}
