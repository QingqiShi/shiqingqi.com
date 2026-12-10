import { BUILT_IN_TOOLS, SERVER, type AgentSessionCall } from "../team.ts";

const ORDER_TOOLS = ["propose_order", "cancel_order", "sign_off"];
/** What every agent reads for itself. */
const READ_TOOLS = [
  "get_status",
  "get_orders",
  "get_trade_log",
  "get_reminders",
  "list_sessions",
  "read_session",
];

/**
 * What is wrong with the tools of a turn: the tools of the agent's role,
 * the read tools every agent has, the names that the agent session may
 * call, the agent process's own tools, and no tool that returns the whole
 * message log.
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
    problem(`the agent process shows ${call.builtInTools.join(", ")}`);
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
  };
  for (const [name, given] of Object.entries(wanted)) {
    if (names.includes(name) !== given) {
      problem(`${given ? "no" : "a"} ${name}`);
    }
  }
  return problems;
}
