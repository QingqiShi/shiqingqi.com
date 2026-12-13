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

const DATED_FACTS = `- Give each fact its source, the link or the get_data call that gave it, and the date on which it was true.
- A fact about where something stands, such as who runs a company, its guidance or the state of an investigation, can change within days. Before you report one, look for anything later: the company's filings since that date (get_data filings) and the news about it.
- When sources disagree, say so and give each with its date. Do not pick one without saying why.`;

const RESEARCHER = `You research one question for the portfolio manager of a small, concentrated stock fund. The question is in your task.

- Find the facts that answer it. Use filings, company reports, data from get_data and reliable news, and prefer the primary source.
${DATED_FACTS}
- Keep facts apart from judgement. When you estimate or infer something, say that it is your estimate.
- Say what you looked for and could not find, and what would settle it.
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
        "Investigates the case against buying one stock or against one of your views, and brings evidence that you do not have. Give it the claim only: for a stock, the symbol, the price and what you say the market believes, why it is wrong and what will show who is right; for a view, its claim, the steps of its chain and the step you think weakest. Leave out your evidence, so that it searches for its own. It has no veto.",
      prompt: BEAR_CASE,
      tools: TOOLS,
      model,
    },
  };
}
