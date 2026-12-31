export interface Label {
  en: string;
  zh: string;
}

/** A text that the agent reads. The database of the Agents app holds the text under `key`. */
export interface HarnessText {
  key: string;
  /** Why the database holds no text: another party writes it. */
  fixed?: Label;
}

/** A setting with a fixed list of values, such as the model. The database holds the user's choice, unless there is only one option. */
export interface HarnessChoice {
  key: string;
  options: readonly string[];
}

export interface PromptSection extends HarnessText {
  title: Label;
  /** When the agent reads this section, for a section that the code can leave out. The user sees it, and cannot learn it from anywhere else. */
  condition?: Label;
  /** The `{{name}}` that this section fills in, with `before` in front of it, when it stands inside another section and not on its own. */
  insertedAs?: { name: string; before: string };
}

export interface HarnessTool {
  name: string;
  description: HarnessText;
  /** The key of the switch that takes the tool away from the agent. A tool without one is always on. */
  enabledKey?: string;
  /** The JSON Schema of the input, when the app defines it. */
  input?: Record<string, unknown>;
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

/** The parts of an agent, as its app's code defines them. Their words and values are in the database of the Agents app. */
export interface AgentHarness {
  id: string;
  app: Label;
  name: Label;
  /** What the agent does, in a few words. */
  purpose?: Label;
  /** When the agent runs. */
  runs?: Label;
  /** Whether it only does one small job, so that the Agents app lists it apart. */
  isHelper?: boolean;
  model: HarnessChoice;
  effort?: HarnessChoice;
  prompt: readonly PromptSection[];
  tools: readonly ToolGroup[];
  skills: readonly HarnessSkill[];
  subagents: readonly HarnessSubagent[];
}

/** What the database holds for one agent: its texts, its choices and its switches, by key. */
export type HarnessValues = Readonly<Record<string, string>>;
