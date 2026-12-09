import { BUILT_IN_TOOLS, SERVER, type SessionCall } from "../team.ts";

const ORDER_TOOLS = ["propose_order", "cancel_order", "sign_off"];
/** What every seat reads for itself. */
const READ_TOOLS = [
  "get_status",
  "get_orders",
  "get_trade_log",
  "get_reminders",
  "list_sessions",
  "read_session",
];

/**
 * What is wrong with the tools of a turn: the tools of the seat's role,
 * the read tools every seat has, the names that the session may call, the
 * agent process's own tools, and no tool that returns the whole record.
 */
export function toolProblems(call: SessionCall): string[] {
  const problems: string[] = [];
  const names = call.tools.map((given) => given.name);
  const expected = [
    ...names.map((name) => `mcp__${SERVER}__${name}`),
    ...call.builtInTools,
  ].toSorted();
  const problem = (what: string) => {
    problems.push(`${call.seat.id}: ${what}`);
  };
  if (
    JSON.stringify([...call.allowedTools].toSorted()) !==
    JSON.stringify(expected)
  ) {
    problem(`the session may call ${call.allowedTools.join(", ")}`);
  }
  if (JSON.stringify(call.builtInTools) !== JSON.stringify(BUILT_IN_TOOLS)) {
    problem(`the agent process shows ${call.builtInTools.join(", ")}`);
  }
  if (names.some((name) => ["read_record", "list_meetings"].includes(name))) {
    problem("a tool returns the whole record");
  }
  const missing = READ_TOOLS.filter((name) => !names.includes(name));
  if (missing.length > 0) problem(`no ${missing.join(", ")}`);
  const isChair = call.seat.role === "pm";
  const orderTools = names.filter((name) => ORDER_TOOLS.includes(name));
  const wantedOrderTools = isChair
    ? ["propose_order", "cancel_order"]
    : call.seat.role === "risk"
      ? ["sign_off"]
      : [];
  if (JSON.stringify(orderTools) !== JSON.stringify(wantedOrderTools)) {
    problem(`order tools ${orderTools.join(", ")}`);
  }
  const wanted = {
    send_message: true,
    speak: true,
    raise_hand: !isChair,
    lower_hand: !isChair,
    hire_analyst: isChair,
    dismiss_analyst: isChair,
    get_investor_notes: isChair,
  };
  for (const [name, given] of Object.entries(wanted)) {
    if (names.includes(name) !== given) {
      problem(`${given ? "no" : "a"} ${name}`);
    }
  }
  return problems;
}
