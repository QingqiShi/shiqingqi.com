import type { AgentHarness, Label } from "@tuja/agent-harness/types";

/** A part of an agent that the user can change, with the value that the agent uses now. */
export interface EditablePart {
  agentId: string;
  agentName: Label;
  key: string;
  title: Label;
  current: string;
}

export function editablePart(
  { id, name }: AgentHarness,
  part: Pick<EditablePart, "key" | "title" | "current">,
): EditablePart {
  return { agentId: id, agentName: name, ...part };
}
