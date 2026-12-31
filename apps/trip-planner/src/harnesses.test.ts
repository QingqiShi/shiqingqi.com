import { agentDefinition } from "@tuja/agent-harness/agent-definition";
import { defaultValues } from "@tuja/agent-harness/default-values";
import { definitionOf } from "@tuja/agent-harness/definition-of";
import { expect, it } from "vitest";
import { harnesses } from "./harnesses.ts";

// The production build registers these, and fails when the Agents app refuses one.
it.each(harnesses())(
  "gives $id a definition that the Agents app takes",
  (agent) => {
    const definition = definitionOf(agent, defaultValues(agent.id));
    expect(agentDefinition.safeParse(definition).error).toBeUndefined();
  },
);
