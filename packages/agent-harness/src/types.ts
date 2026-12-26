export interface Label {
  en: string;
  zh: string;
}

/** A text that the agent reads. Its `key` finds the user's edit of it, so a key never changes once it has shipped. */
export interface HarnessText {
  key: string;
  text: string;
  /** Why the Agents app does not let the user edit the text. */
  fixed?: Label;
}

/** A setting with a fixed list of values, such as the model. */
export interface HarnessChoice {
  key: string;
  value: string;
  options: readonly string[];
}

export interface PromptSection extends HarnessText {
  title: Label;
}

export interface HarnessTool {
  name: string;
  description: HarnessText;
  /** The key of the switch that takes the tool away from the agent. A tool without one is always on. */
  enabledKey?: string;
  /** The JSON Schema of the input, when the app defines it. */
  input?: unknown;
}

export interface ToolGroup {
  id: string;
  name: Label;
  tools: readonly HarnessTool[];
}

export interface HarnessSkill {
  name: string;
  /** What the agent reads to decide whether it needs the skill. */
  description: HarnessText;
  /** What the agent reads once it loads the skill. */
  body: HarnessText;
  enabledKey: string;
}

export interface HarnessSubagent {
  id: string;
  name: Label;
  model: HarnessChoice;
  effort?: HarnessChoice;
  description?: HarnessText;
  prompt: readonly PromptSection[];
  tools: readonly string[];
}

/** An agent as its app's code defines it, before the user's edits. */
export interface AgentHarness {
  id: string;
  app: Label;
  name: Label;
  /** What the agent does, in a few words. */
  purpose: Label;
  /** When the agent runs. */
  runs: Label;
  /** Whether it only does one small job, so that the Agents app lists it apart. */
  isHelper?: boolean;
  model: HarnessChoice;
  effort?: HarnessChoice;
  prompt: readonly PromptSection[];
  tools: readonly ToolGroup[];
  skills: readonly HarnessSkill[];
  subagents: readonly HarnessSubagent[];
}

/** The user's edits of one agent: the text or value that replaces the one in the code, by key. */
export type HarnessEdits = Readonly<Record<string, string>>;
