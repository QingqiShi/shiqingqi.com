import { BUILT_IN_TOOLS, SERVER, type AgentSessionCall } from "../team.ts";

const ORDER_TOOLS = ["propose_order", "cancel_order", "sign_off"];
/** The read tools that every agent has. */
const READ_TOOLS = [
  "get_status",
  "get_orders",
  "get_trade_log",
  "get_reminders",
  "list_sessions",
  "read_session",
  "get_cases",
  "get_cash_views",
  "get_scoreboard",
];

/**
 * What is wrong with the tools of a turn. A turn must have the tools of the
 * agent's role, the read tools that every agent has, an allowed-tools list
 * that matches its tools, and the built-in tools of the Claude Agent SDK. No
 * tool may return the whole message log.
 */
export function toolProblems(call: AgentSessionCall): string[] {
  const problems: string[] = [];
  const names = call.tools.map((given) => given.name);
  const expected = [
    ...names.map((name) => `mcp__${SERVER}__${name}`),
    ...call.builtInTools,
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
  const missing = READ_TOOLS.filter((name) => !names.includes(name));
  if (missing.length > 0) problem(`no ${missing.join(", ")}`);
  const isPm = call.agent.role === "pm";
  const orderTools = names.filter((name) => ORDER_TOOLS.includes(name));
  const wantedOrderTools = isPm
    ? ["propose_order", "cancel_order"]
    : call.agent.role === "risk"
      ? ["sign_off"]
      : [];
  if (JSON.stringify(orderTools) !== JSON.stringify(wantedOrderTools)) {
    problem(`order tools ${orderTools.join(", ")}`);
  }
  const wanted = {
    send_private_message: true,
    speak: true,
    raise_hand: !isPm,
    lower_hand: !isPm,
    hire_analyst: isPm,
    dismiss_analyst: isPm,
    get_investor_notes: isPm,
    write_case: isPm,
    score_case: isPm,
    write_cash_view: isPm,
    score_cash_view: isPm,
    write_ideal_portfolio: isPm,
    resolve_differences: isPm,
  };
  for (const [name, given] of Object.entries(wanted)) {
    if (names.includes(name) !== given) {
      problem(`${given ? "no" : "a"} ${name}`);
    }
  }
  return problems;
}
