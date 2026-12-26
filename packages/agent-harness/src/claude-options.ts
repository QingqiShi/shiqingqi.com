/** What the user can choose for an agent that calls the Claude API. */
export const CLAUDE_OPTIONS = {
  models: [
    "claude-haiku-5-5",
    "claude-sonnet-5-6",
    "claude-opus-5-6",
    "claude-fable-5-2",
  ],
  efforts: ["low", "medium", "high", "xhigh", "max"],
} as const;
