import { expect, it } from "vitest";
import { mergedRoute, type MergedToolName } from "./merged-tools.ts";
import { RUNNER_TOOL_INPUTS } from "./runner-tool-inputs.ts";

const id = "00000000-0000-4000-8000-000000000001";

const scored = { id, outcome: "right", note: "[made-up] It grew." };
const set = {
  conditions: [{ measure: "market_value_usd", above: 1 }],
  movers: { movePct: 7, minMarketValueUsd: 0 },
  reason: "[made-up] Large ones.",
};
const asked = { question: "[made-up] Who pays?", symbol: "ACME" };
const close = { result: "answered", answer: "[made-up] The shops." };
const reason = "[made-up] Too large.";

/** Each call of a merged tool, with the server tools that it stands for. */
const CALLS: [MergedToolName, unknown, string][] = [
  ["get_status", {}, "get_status get_investor_notes"],
  [
    "get_status",
    { scoreboard: true },
    "get_status get_investor_notes get_scoreboard",
  ],
  ["get_judgements", { kind: "case" }, "get_cases"],
  ["get_judgements", { kind: "case", key: "ACME", version: 2 }, "get_cases"],
  ["get_judgements", { kind: "view", key: "market" }, "get_views"],
  ["get_judgements", { kind: "cash_view" }, "get_cash_views"],
  ["get_judgements", { kind: "question", key: id }, "get_questions"],
  ["score_judgement", { kind: "case", ...scored }, "score_case"],
  ["score_judgement", { kind: "view", ...scored }, "score_view"],
  ["score_judgement", { kind: "cash_view", ...scored }, "score_cash_view"],
  ["write_question", asked, "open_question"],
  ["write_question", { id, findings: "[made-up] Two." }, "update_question"],
  ["write_question", { id, close }, "close_question"],
  ["cancel", { what: "order", id, reason }, "cancel_order"],
  ["cancel", { what: "reminder", id, reason }, "cancel_reminder"],
  ["cancel", { what: "session", id }, "cancel_planned_session"],
  ["run_screen", {}, "get_screen"],
  ["run_screen", { set }, "write_screen get_screen"],
];

it("turns each call of a merged tool into the right calls of the server's tools, with inputs that they accept", () => {
  for (const [name, input, serverTools] of CALLS) {
    const route = mergedRoute(name, input);
    if ("problem" in route) throw new Error(route.problem);
    expect(route.calls.map((call) => call.name).join(" ")).toBe(serverTools);
    for (const call of route.calls) {
      const sent: unknown = JSON.parse(JSON.stringify(call.input));
      expect(() =>
        RUNNER_TOOL_INPUTS[call.name].input.parse(sent),
      ).not.toThrow();
    }
  }
});

it("refuses a call that leaves open what to do", () => {
  const refused = [
    ["cancel", { what: "order", id }],
    ["write_question", { id }],
    ["write_question", { id, question: "[made-up] Who pays?" }],
    ["get_judgements", { kind: "question", key: "ACME" }],
    ["get_judgements", { kind: "case", version: 2 }],
  ] as const;
  for (const [name, input] of refused) {
    expect(mergedRoute(name, input)).toHaveProperty("problem");
  }
});
