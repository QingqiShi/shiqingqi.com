import { editedText } from "@tuja/agent-harness/edited-text";
import type { HarnessEdits } from "@tuja/agent-harness/types";
import type { AgentHarness, Label } from "@tuja/agent-harness/types";

/** A part of an agent that the user can change, with the value that applies now. */
export interface EditablePart {
  agentId: string;
  agentName: Label;
  key: string;
  title: Label;
  /** The value in the code. */
  original: string;
  /** The value that the agent uses now. */
  current: string;
}

export function editablePart(
  { id, name }: AgentHarness,
  edits: HarnessEdits,
  { key, title, original }: Pick<EditablePart, "key" | "title" | "original">,
): EditablePart {
  return {
    agentId: id,
    agentName: name,
    key,
    title,
    original,
    current: editedText(edits, key, original),
  };
}
