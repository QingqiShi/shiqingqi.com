import { defaultValues } from "@tuja/agent-harness/default-values";
import type { AgentHarness, HarnessChoice } from "@tuja/agent-harness/types";
import { choiceOf, valueOf } from "@tuja/agent-harness/value-of";
import { expect, it } from "vitest";
import harnesses from "#src/_generated/harnesses.json";

const AGENTS: readonly AgentHarness[] = harnesses;

function textsOf({ prompt, tools, skills, subagents }: AgentHarness) {
  return [
    ...prompt,
    ...tools.flatMap((group) => group.tools.map((tool) => tool.description)),
    ...skills.flatMap(({ description, body }) => [description, body]),
    ...subagents.flatMap((each) => [
      ...each.prompt,
      ...(each.description ? [each.description] : []),
    ]),
  ].filter(({ fixed }) => !fixed);
}

function choicesOf({ model, effort, subagents }: AgentHarness) {
  return [
    model,
    effort,
    ...subagents.flatMap((each) => [each.model, each.effort]),
  ].filter(
    (choice): choice is HarnessChoice =>
      choice !== undefined && choice.options.length > 1,
  );
}

// An agent refuses to run without one of these, so a part that is new in an
// app's code needs a migration here.
it.each(AGENTS)("gives $id a value for every part", (agent) => {
  const values = defaultValues(agent.id);
  for (const { key } of textsOf(agent)) {
    expect(valueOf(values, key).trim(), key).not.toBe("");
  }
  for (const { key, options } of choicesOf(agent)) {
    expect(options).toContain(choiceOf(values, key, options));
  }
});
