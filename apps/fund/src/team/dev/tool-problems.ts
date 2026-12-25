import { browserTools } from "../browser-server.ts";
import { BUILT_IN_TOOLS, SERVER, type AgentSessionCall } from "../team.ts";

/** The read tools that the portfolio manager has. */
const READ_TOOLS = [
  "get_status",
  "get_orders",
  "get_trade_log",
  "get_reminders",
  "get_investor_notes",
  "get_cases",
  "get_views",
  "get_cash_views",
  "get_screen",
  "get_scoreboard",
  "get_questions",
];

/** The tools that write the fund's records and orders. */
const WRITE_TOOLS = [
  "place_order",
  "cancel_order",
  "write_own_case",
  "write_watch_case",
  "write_pass_case",
  "write_conclusion",
  "score_case",
  "write_view",
  "score_view",
  "write_cash_view",
  "score_cash_view",
  "write_screen",
  "open_question",
  "update_question",
  "close_question",
];

/** The tools of the former team, which no turn may have. */
const FORMER_TOOLS = [
  "propose_order",
  "sign_off",
  "send_private_message",
  "speak",
  "raise_hand",
  "lower_hand",
  "hire_analyst",
  "dismiss_analyst",
];

/**
 * What is wrong with the tools of a turn. The portfolio manager must have
 * the read tools and the write tools, an allowed-tools list that matches
 * its tools, and the built-in tools of the Claude Agent SDK. No turn may
 * have a tool of the former team, or a tool that returns the whole message
 * log.
 */
export function toolProblems(call: AgentSessionCall): string[] {
  const problems: string[] = [];
  const names = call.tools.map((given) => given.name);
  const expected = [
    ...names.map((name) => `mcp__${SERVER}__${name}`),
    ...call.builtInTools,
    ...browserTools(),
  ].toSorted();
  const problem = (what: string) => {
    problems.push(`${call.agent.id}: ${what}`);
  };
  if (
    JSON.stringify([...call.allowedTools].toSorted()) !==
    JSON.stringify(expected)
  ) {
    problem(`the agent session may call ${call.allowedTools.join(", ")}`);
  }
  if (JSON.stringify(call.builtInTools) !== JSON.stringify(BUILT_IN_TOOLS)) {
    problem(`the built-in tools are ${call.builtInTools.join(", ")}`);
  }
  if (
    names.some((name) =>
      ["read_message_log", "list_team_sessions"].includes(name),
    )
  ) {
    problem("a tool returns the whole message log");
  }
  const missing = [...READ_TOOLS, ...WRITE_TOOLS].filter(
    (name) => !names.includes(name),
  );
  if (missing.length > 0) problem(`no ${missing.join(", ")}`);
  const former = FORMER_TOOLS.filter((name) => names.includes(name));
  if (former.length > 0) problem(`the former team's ${former.join(", ")}`);
  return problems;
}
