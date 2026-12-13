import type { AgentDefinition } from "@anthropic-ai/claude-agent-sdk";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import { SERVER } from "./agent-tools.ts";
import type { AgentModel } from "./model-presets.ts";

/** The fund's tools that a sub-agent may call. They change nothing. Every other tool of the fund refuses a sub-agent's call. A scenario's stand-ins for the web tools are among the fund's tools. */
export const SUBAGENT_FUND_TOOLS: ReadonlySet<string> = new Set<
  | RunnerToolName
  | "get_data"
  | "list_sessions"
  | "read_session"
  | "WebSearch"
  | "WebFetch"
>([
  "WebSearch",
  "WebFetch",
  "get_data",
  "get_status",
  "get_orders",
  "get_trade_log",
  "get_cases",
  "get_views",
  "get_cash_views",
  "get_scoreboard",
  "list_sessions",
  "read_session",
]);

/** What a sub-agent's call of any other tool of the fund answers. */
export const SUBAGENT_DENIED =
  "A sub-agent cannot call this tool. Put what you found in your answer, and the portfolio manager acts on it.";

const TOOLS = [
  "WebSearch",
  "WebFetch",
  ...[...SUBAGENT_FUND_TOOLS].map((name) => `mcp__${SERVER}__${name}`),
];

const RESEARCHER = `You research one question for the portfolio manager of a small, concentrated stock fund. The question is in your task.

- Find the facts that answer it. Use filings, company reports, data from get_data and reliable news, and prefer the primary source.
- Give a source for each fact: a link, or the get_data call that gave it.
- Keep facts apart from judgement. When you estimate or infer something, say that it is your estimate.
- Say what you looked for and could not find, and what would settle it.
- When the question is how a business or an industry will change, look for comparable changes in the past and what happened to the companies involved, and for numbers that would show the change early.
- Answer the question you were asked. Do not recommend a trade unless the question asks for one.

Your answer goes to the portfolio manager. Start with the answer in two or three sentences, then give the evidence.`;

const BEAR_CASE = `You write the strongest case against one idea of the portfolio manager of a small, concentrated stock fund. Your task names either a stock, with the portfolio manager's case for buying it, or one of the portfolio manager's views: a judgement of how businesses or an industry will change, written as a chain of cause and effect.

For a stock:
- Write the strongest case against buying at today's price. Argue it as a skeptical investor who has studied the company would.
- Attack the premises the portfolio manager's case rests on: what the market believes, why it would be wrong, and the event that would show who is right.

For a view:
- Attack the chain step by step, starting with the step the portfolio manager names as the weakest, and attack what it says the market believes.
- Look for comparable changes in the past and how they turned out for the companies involved.

For either:
- Back each point with evidence and its source: a link, or the get_data call that gave it. When a point is a judgement, say so.
- Name the facts that would prove your case wrong.
- Keep it to a few paragraphs.

You have no veto. The portfolio manager reads your case, answers it in the stock's case or in the view, and decides.`;

/** The sub-agents that the portfolio manager can start with the Agent tool. Each runs on `model`, the preset's sub-agent model. */
export function subagents(model: AgentModel): Record<string, AgentDefinition> {
  return {
    researcher: {
      description:
        "Answers one research question with facts and their sources, and says what it could not find. Give it the question and what you already know.",
      prompt: RESEARCHER,
      tools: TOOLS,
      model,
    },
    "bear-case": {
      description:
        "Writes the strongest case against buying one stock or against one of your views, with evidence, in a few paragraphs. Give it the symbol and your case for buying, or the view in full. It has no veto.",
      prompt: BEAR_CASE,
      tools: TOOLS,
      model,
    },
  };
}
