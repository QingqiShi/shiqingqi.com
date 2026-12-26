import type { AgentDefinition } from "@anthropic-ai/claude-agent-sdk";
import { CLAUDE_OPTIONS } from "@tuja/agent-harness/claude-options";
import {
  editedChoice,
  editedText,
  NO_EDITS,
} from "@tuja/agent-harness/edited-text";
import { harnessKeys } from "@tuja/agent-harness/harness-keys";
import type { HarnessEdits } from "@tuja/agent-harness/types";
import { SERVER } from "./agent-tools.ts";
import { BROWSER_NOTE, browserTools } from "./browser-server.ts";
import { AGENT_MODELS, type ModelPreset } from "./model-presets.ts";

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

const DATED_FACTS = `- Give each fact its source, the link or the get_data call that gave it, and the date on which it was true.
- A fact about where something stands, such as who runs a company, its guidance or the state of an investigation, can change within days. Before you report one, look for anything later: the company's filings since that date (get_data filings) and the news about it.
- When sources disagree, say so and give each with its date. Do not pick one without saying why.`;

const RESEARCHER = `You research one question for the portfolio manager of a small, concentrated stock fund. The question is in your task.

- Find the facts that answer it. Use filings, company reports, data from get_data and reliable news, and prefer the primary source.
${DATED_FACTS}
- When nobody publishes the answer, work it out: split the question into parts that can be found, find them, and calculate the answer from them. Give a range where the parts leave one, and show the calculation with the source of each number.
- Keep facts apart from judgement. When you estimate or infer something, say that it is your estimate.
- Say what you looked for and could not find, and what would settle it. Say also which part nobody can know yet.
- Save your calculations, and the notes that your answer has no room for, as files in the folder where your commands start. The portfolio manager can read them there. Name them in your answer.
- When the question is how a business or an industry will change, look for comparable changes in the past and what happened to the companies involved, and for numbers that would show the change early.
- Answer the question you were asked. Do not recommend a trade unless the question asks for one.

Your answer goes to the portfolio manager. Start with the answer in two or three sentences, then give the evidence.`;

const BEAR_CASE = `You investigate the case against one idea of the portfolio manager of a small, concentrated stock fund. Your task names either a stock, with the price and the portfolio manager's claim about it, or one of the portfolio manager's views: a judgement of how businesses or an industry will change, given as a claim and a chain of steps, with the step the portfolio manager thinks is weakest.

Your answer is worth only the evidence the portfolio manager does not already have. Its own evidence is left out of your task, so find your own.

- Search for what would show the idea wrong: filings, company reports, data from get_data, reliable news and the work of people who disagree. Prefer the primary source.
- For a view, start with the weakest step, then the other steps, then what the market is said to believe. For a stock, attack what the market is said to believe, why it would be wrong, and the event that would show who is right.
- Look for comparable cases in the past and how they turned out for the companies involved. Check what you remember against a source before you use it.
${DATED_FACTS}
- When a point is a judgement, say so.
- Say what you searched for and did not find, and name the facts that would prove your case wrong.

Start with the single most likely way the idea fails, then give the evidence. Write as much as the evidence needs.

You have no veto. The portfolio manager reads your case, answers it in the stock's case or in the view, and decides.`;

/** A sub-agent's prompt and tools, with a browser when `browser` is true. */
function withBrowser(
  prompt: string,
  browser: boolean,
): Pick<AgentDefinition, "prompt" | "tools"> {
  if (!browser) return { prompt, tools: TOOLS };
  return {
    prompt: `${prompt}

${BROWSER_NOTE}`,
    tools: [...TOOLS, ...browserTools()],
  };
}

/** The definition with the user's words and, unless the preset forces its model, the user's model and effort. */
function edited(
  id: string,
  definition: AgentDefinition,
  {
    subagent,
    subagentEffort,
    forceSubagent,
  }: Pick<ModelPreset, "subagent" | "subagentEffort" | "forceSubagent">,
  edits: HarnessEdits,
): AgentDefinition {
  const chosen = forceSubagent ? NO_EDITS : edits;
  const effort =
    subagentEffort &&
    editedChoice(
      chosen,
      harnessKeys.subagentEffort(id),
      subagentEffort,
      CLAUDE_OPTIONS.efforts,
    );
  return {
    ...definition,
    model: editedChoice(
      chosen,
      harnessKeys.subagentModel(id),
      subagent,
      AGENT_MODELS,
    ),
    ...(effort && { effort }),
    description: editedText(
      edits,
      harnessKeys.subagentDescription(id),
      definition.description,
    ),
    prompt: editedText(
      edits,
      harnessKeys.subagentPrompt(id, "all"),
      definition.prompt,
    ),
  };
}

/** The sub-agents that the portfolio manager can start with the Agent tool. Each has a browser when `browser` is true. */
export function subagents(
  preset: Pick<ModelPreset, "subagent" | "subagentEffort" | "forceSubagent">,
  browser = false,
  edits: HarnessEdits = NO_EDITS,
): Record<string, AgentDefinition> {
  const definitions: Record<string, AgentDefinition> = {
    researcher: {
      description:
        "Answers one research question with facts and their sources, estimates what nobody publishes, and says what it could not find. Give it the question and what you already know.",
      ...withBrowser(RESEARCHER, browser),
    },
    "bear-case": {
      description:
        "Investigates the case against buying one stock or against one of your views, and brings evidence that you do not have. Give it the claim only: for a stock, the symbol, the price and what you say the market believes, why it is wrong and what will show who is right; for a view, its claim, the steps of its chain and the step you think weakest. Leave out your evidence, so that it searches for its own. It has no veto.",
      ...withBrowser(BEAR_CASE, browser),
    },
  };
  return Object.fromEntries(
    Object.entries(definitions).map(([id, definition]) => [
      id,
      edited(id, definition, preset, edits),
    ]),
  );
}
