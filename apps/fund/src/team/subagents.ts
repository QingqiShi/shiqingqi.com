import type { AgentDefinition } from "@anthropic-ai/claude-agent-sdk";
import { CLAUDE_OPTIONS } from "@tuja/agent-harness/claude-options";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { HarnessValues } from "@tuja/agent-harness/types";
import { choiceOf, promptOf, valueOf } from "@tuja/agent-harness/value-of";
import { SERVER } from "./agent-tools.ts";
import { browserTools } from "./browser-server.ts";
import { AGENT_MODELS, type ModelPreset } from "./model-preset.ts";
import { browserNote } from "./system-prompt.ts";

/** The fund's tools that a sub-agent may call: get_data, bash to compute on the files that get_data saves, and a scenario's stand-ins for the web tools. Every other tool of the fund refuses a sub-agent's call. The bear-case sub-agent must find its own evidence, so no sub-agent reads the portfolio manager's cases, views or orders. */
export const SUBAGENT_FUND_TOOLS: ReadonlySet<string> = new Set<
  "bash" | "get_data" | "WebSearch" | "WebFetch"
>(["WebSearch", "WebFetch", "bash", "get_data"]);

/** What a sub-agent's call of any other tool of the fund answers. */
export const SUBAGENT_DENIED =
  "A sub-agent cannot call this tool. Put what you found in your answer, and the portfolio manager acts on it.";

const TOOLS = [
  "WebSearch",
  "WebFetch",
  ...[...SUBAGENT_FUND_TOOLS].map((name) => `mcp__${SERVER}__${name}`),
];

/** The sub-agents that the portfolio manager can start with the Agent tool. */
export const SUBAGENT_IDS = ["researcher", "bear-case"] as const;

function definition(
  id: string,
  values: HarnessValues,
  { subagent, forceSubagent }: Pick<ModelPreset, "subagent" | "forceSubagent">,
  browser: boolean,
): AgentDefinition {
  return {
    ...(forceSubagent
      ? { model: subagent }
      : {
          model: choiceOf(values, harnessKeys.subagentModel(id), AGENT_MODELS),
          effort: choiceOf(
            values,
            harnessKeys.subagentEffort(id),
            CLAUDE_OPTIONS.efforts,
          ),
        }),
    description: valueOf(values, harnessKeys.subagentDescription(id)),
    prompt: promptOf(
      [{ key: harnessKeys.subagentPrompt(id, "all") }],
      values,
      browserNote(values, browser, "\n\n"),
    ),
    tools: browser ? [...TOOLS, ...browserTools()] : TOOLS,
  };
}

/** The definitions of the sub-agents. Each has a browser when `browser` is true. */
export function subagents(
  values: HarnessValues,
  preset: Pick<ModelPreset, "subagent" | "forceSubagent">,
  { browser }: { browser: boolean },
): Record<string, AgentDefinition> {
  return Object.fromEntries(
    SUBAGENT_IDS.map((id) => [id, definition(id, values, preset, browser)]),
  );
}
