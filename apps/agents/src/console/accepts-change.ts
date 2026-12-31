import { OFF, ON } from "@tuja/agent-harness/harness-keys";
import type { AgentHarness, HarnessText } from "@tuja/agent-harness/types";
import { choicesOf } from "#src/integration/choices-of.ts";
import type { ValueChange } from "#src/values/save-values.ts";

/** Whether the agent has the part that the change is for, and the part can have that value. */
export function acceptsChange(
  agent: AgentHarness,
  { key, value }: ValueChange,
): boolean {
  const { prompt, tools, skills, subagents } = agent;
  const allTools = tools.flatMap((group) => group.tools);
  const texts: (HarnessText | undefined)[] = [
    ...prompt,
    ...allTools.map(({ description }) => description),
    ...skills.flatMap(({ description, body }) => [description, body]),
    ...subagents.flatMap((each) => [each.description, ...each.prompt]),
  ];
  if (texts.some((text) => text?.key === key && !text.fixed)) return true;
  const choice = choicesOf(agent).find((each) => each.key === key);
  if (choice) return choice.options.includes(value);
  return (
    [...allTools, ...skills].some(({ enabledKey }) => enabledKey === key) &&
    (value === ON || value === OFF)
  );
}
