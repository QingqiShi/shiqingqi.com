import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { RESEARCH_TOOLS } from "#src/research/research-tools.ts";
import { fakeSourceProvider } from "#src/research/testing/fake-source-provider.ts";
import { noLongerWithFund } from "./address-problem.ts";
import { failedChecks, pmUnavailableNote } from "./finish-day.ts";
import type { OpeningFacts } from "./load-opening-facts.ts";
import { LogsFolder } from "./logs-folder.ts";
import {
  cannotBegin,
  cannotEnd,
  PM_NO_PRIVATE_MESSAGES,
  couldNotSpeak,
  didNotSpeak,
  END_ALONE,
  CALLED_ON_LINE,
  handsLine,
  everyoneHeardLine,
  MEETING_ENDED,
  MEETING_RULES,
  NO_HANDS,
  NO_MEETING,
  NO_PRIVATE_MESSAGES,
  NOT_CALLED_ON,
  notSpokenYet,
  NOTHING_TO_SAY,
} from "./meeting-rules.ts";
import { ProcessMetricsLog } from "./process-metrics-log.ts";
import { analystAgent, Roster } from "./roster.ts";
import {
  dateTimeLine,
  openingMessage,
  resumeLine,
  agentResumeLine,
  EARLIER_HEADING,
  signOffRequest,
  signOffResult,
  unsignedLine,
} from "./run-team-session.ts";
import { ServerClient } from "./server-client.ts";
import { dismissedAnswer, hiredAnswer, joinedLine } from "./staffing.ts";
import { teamFolders } from "./team-folders.ts";
import { Team } from "./team.ts";
import { busyName } from "./turn-messages.ts";
import { agentUnavailableLine } from "./unavailable-agents.ts";
import { reportLine } from "./undelivered.ts";
import { failureReason, RETRY_LINE } from "./with-retries.ts";

/** The SDK takes zod 3 or zod 4 shapes; the agents' tools use zod 4 only. */
function zodShape(shape: unknown): z.ZodRawShape {
  if (typeof shape !== "object" || shape === null) {
    throw new Error("A tool input is not a shape.");
  }
  const entries = Object.entries(shape).map(
    ([key, value]: [string, unknown]) => {
      if (!(value instanceof z.ZodType)) {
        throw new Error(`${key} is not a zod 4 type.`);
      }
      return [key, value] as const;
    },
  );
  return Object.fromEntries(entries);
}

const hire = analystAgent({
  id: "analyst-semiconductors",
  name: "Semiconductors Analyst",
  brief:
    "Cover the chip makers and their suppliers. Bring me the two or three ideas you would put money behind.",
});
const roster = new Roster();
roster.join(hire);
roster.join(
  analystAgent({
    id: "analyst-banks",
    name: "Banks Analyst",
    brief: "Cover the banks.",
  }),
);
const AGENTS = roster.agents;

const folders = teamFolders({});
const server = new ServerClient("http://server.invalid", "not-a-secret");
const team = new Team({
  folders,
  roster,
  server,
  research: fakeSourceProvider({}),
  sessions: {
    run: () => Promise.reject(new Error("No agent session runs in this test.")),
    stop: () => {},
  },
  files: {
    beforeCommand: (_agentId, command) => ({ start: Date.now(), command }),
    afterCommand: () => Promise.resolve(),
    afterTurn: () => Promise.resolve(),
    hire: () => Promise.resolve(),
  },
  logs: new LogsFolder(server, folders, "pm", roster.nameOf, () => {}),
  language: "zh",
  metrics: new ProcessMetricsLog("2026-11-25-2"),
  log: () => {},
});

/**
 * Every tool name that the runner has ever given an agent or keeps for
 * itself. Only names with an underscore count, because recommend and
 * challenge are also plain words in the prompts.
 */
const TOOL_NAMES = [
  ...Object.keys(RUNNER_TOOL_INPUTS),
  ...RESEARCH_TOOLS.map((researchTool) => researchTool.name),
  "run_code",
  "withdraw_order",
  "add_minutes",
  "read_minutes",
  "list_files",
  "read_file",
  "file_history",
  "list_reminders",
  "get_book",
  "get_splits",
  "get_recommendations",
  "get_data",
  "ask_colleague",
  "speak_to",
  "list_sessions",
  "read_session",
  "send_private_message",
  "raise_hand",
  "lower_hand",
  "hire_analyst",
  "dismiss_analyst",
].filter((name) => name.includes("_"));

function namedTools(text: string, allowed: ReadonlySet<string>): string[] {
  return TOOL_NAMES.filter(
    (name) => !allowed.has(name) && new RegExp(`\\b${name}\\b`).test(text),
  );
}

const span = { fundPct: 1.2, sp500Pct: 2.4, differencePct: -1.2 };
const facts: OpeningFacts = {
  scoreboard: {
    fund: {
      startedOn: "2026-10-01",
      asOfClose: "2026-11-24",
      netValue: 25_298,
      sinceStart: { from: "2026-10-01", ...span },
      last30Days: { from: "2026-10-26", ...span },
      investedPct: 61.5,
      cashPct: 38.5,
      costOfCash: { usd: 120.5, pctOfNetValue: 0.5 },
    },
    passed: {
      stocks: [{ symbol: "GLOBX", beatSp500ByPct: 4.2 }],
      beatSp500: 1,
    },
    spending: {
      thisMonthUsd: 12.5,
      last30DaysUsd: 20,
      yearlyReturnToCoverPct: 1,
    },
    judgement: {
      cases: { right: 1, wrong: 0, overdue: 1 },
      cashViews: { right: 0, wrong: 0, overdue: 1 },
    },
    purchaseLimit: { limitPct: 40, hitRate: 0.6, judged: 0, hits: 0 },
  },
  previousSessionBegan: "2026-11-24T13:15:00Z",
  moves: {
    fromClose: "2026-11-21",
    toClose: "2026-11-24",
    sp500Pct: 0.4,
    stocks: [{ symbol: "ACME", decision: "own", movePct: -6.2 }],
  },
  proofDue: [{ id: "c1", symbol: "ACME", version: 2, proofBy: "2026-11-24" }],
  wrongIfDue: [
    { symbol: "ACME", condition: "Backlog falls", checkBy: "2026-11-24" },
  ],
  cashViewsDue: [{ id: "v1", writtenOn: "2026-11-01", checkOn: "2026-11-24" }],
  orders: {
    filled: [{ symbol: "ACME", side: "buy", status: "filled" }],
    cancelled: [{ symbol: "GLOBX", side: "buy", status: "cancelled" }],
    expired: [{ symbol: "INITECH", side: "sell", status: "expired" }],
  },
  investorNotes: 1,
  deskNotes: 2,
  dueReminders: 2,
  unconfirmedSplits: 1,
};

/** What the runner says to the PM alone. */
const PM_MESSAGES = [
  openingMessage(facts, new Date("2026-11-25T13:15:00Z"), [
    "playbook.md has been set back to an earlier version.",
  ]),
  ...failedChecks({
    idealPortfolio: false,
    differencesResolved: false,
    cash: {
      pct: 38.5,
      asOfClose: "2026-11-24",
      needsView: true,
      viewCheckOn: null,
    },
  }),
  ...failedChecks({
    idealPortfolio: true,
    differencesResolved: false,
    cash: {
      pct: 5,
      asOfClose: "2026-11-24",
      needsView: false,
      viewCheckOn: null,
    },
  }),
]
  .map((part) => (typeof part === "string" ? part : part.line))
  .join("\n");

/** What the runner says to the agents. The playbook's text is the team's, not the runner's. */
const MESSAGES = [
  dateTimeLine(new Date("2026-11-28T14:00:00Z")),
  resumeLine({ calledOn: AGENTS.at(-1)?.id }, roster),
  agentResumeLine({ calledOn: undefined }),
  EARLIER_HEADING,
  signOffRequest([{ id: "o3", symbol: "AAPL" }]),
  signOffResult({ orders: [] }),
  RETRY_LINE,
  joinedLine(hire),
  hiredAnswer(hire),
  dismissedAnswer(hire),
  noLongerWithFund(hire),
  ...AGENTS.map((agent) =>
    agentUnavailableLine(
      agent,
      failureReason("error_during_execution: spawn failed"),
      3,
    ),
  ),
  pmUnavailableNote("error_during_execution: no answer", "en"),
  pmUnavailableNote("error_during_execution: no answer", "zh"),
  unsignedLine([
    { id: "o4", symbol: "AAPL", side: "buy", quantity: 3, limitPrice: 210 },
  ]),
  CALLED_ON_LINE,
  reportLine(hire.name, "Done."),
  busyName({ name: hire.name, sent: false, reported: true }),
  MEETING_ENDED,
  handsLine(AGENTS.map((agent) => agent.name)),
  everyoneHeardLine(AGENTS.map((agent) => agent.name)),
  everyoneHeardLine([]),
  MEETING_RULES,
  NO_PRIVATE_MESSAGES,
  PM_NO_PRIVATE_MESSAGES,
  END_ALONE,
  NOTHING_TO_SAY,
  cannotBegin(
    AGENTS.map((agent) => agent.name),
    AGENTS.map((agent) => agent.name),
  ),
  cannotEnd(
    AGENTS.map((agent) => agent.name),
    true,
  ),
  ...AGENTS.map(couldNotSpeak),
  ...AGENTS.map(didNotSpeak),
  ...AGENTS.map((agent) => notSpokenYet(agent.name)),
  NO_HANDS,
  NO_MEETING,
  NOT_CALLED_ON,
].join("\n");

const ORDER_TOOLS = ["propose_order", "cancel_order", "sign_off"];
const PM_RECORD_TOOLS = [
  "write_case",
  "score_case",
  "write_cash_view",
  "score_cash_view",
  "write_ideal_portfolio",
  "resolve_differences",
];
const namesOf = (agentId: string) =>
  team.toolsOf(agentId).map((agentTool) => agentTool.name);

describe.each(AGENTS.map((agent) => agent.id))("what %s sees", (agentId) => {
  const tools = team.toolsOf(agentId);
  const own = new Set(tools.map((agentTool) => agentTool.name));

  it("names no tool that the agent does not have", () => {
    const read = [
      team.promptOf(agentId),
      ...tools.map((agentTool) => agentTool.description),
    ].join("\n");
    expect(namedTools(read, own)).toEqual([]);
  });

  it("gives every tool an input that converts to JSON schema as the tool server does", () => {
    for (const agentTool of tools) {
      expect(() =>
        z.toJSONSchema(z.object(zodShape(agentTool.inputSchema)), {
          io: "input",
        }),
      ).not.toThrow();
    }
  });

  it("lets the agent session call exactly its tools and the built-in tools of the Claude Agent SDK", () => {
    const agent = AGENTS.find((candidate) => candidate.id === agentId);
    if (agent === undefined) throw new Error(agentId);
    expect(team.allowedTools(agent).toSorted()).toEqual(
      [
        ...[...own].map((name) => `mcp__fund__${name}`),
        ...team.builtInTools(),
      ].toSorted(),
    );
  });

  it("gives no tool that returns a colleague's private messages or working notes", () => {
    const allowed = new Set([
      "bash",
      "get_data",
      "list_sessions",
      "read_session",
      "get_status",
      "get_orders",
      "get_trade_log",
      "get_reminders",
      "set_reminder",
      "cancel_reminder",
      "get_investor_notes",
      "get_cases",
      "get_cash_views",
      "get_scoreboard",
      ...PM_RECORD_TOOLS,
      ...ORDER_TOOLS,
      "send_private_message",
      "speak",
      "raise_hand",
      "lower_hand",
      "hire_analyst",
      "dismiss_analyst",
    ]);
    expect([...own].filter((name) => !allowed.has(name))).toEqual([]);
  });
});

describe("the messages of the runner", () => {
  it("name only tools that every agent has", () => {
    const everyAgent = new Set(
      AGENTS.map((agent) => namesOf(agent.id)).reduce((common, names) =>
        common.filter((name) => names.includes(name)),
      ),
    );
    expect(namedTools(MESSAGES, everyAgent)).toEqual([]);
  });

  it("name to the PM only tools that the PM has", () => {
    expect(namedTools(PM_MESSAGES, new Set(namesOf(roster.pm().id)))).toEqual(
      [],
    );
  });
});

describe("the tools of each agent", () => {
  it("the PM: private messages, speak, its order tools, hiring and dismissing, and no hands", () => {
    const names = namesOf(roster.pm().id);
    expect(names).toEqual(
      expect.arrayContaining([
        "send_private_message",
        "speak",
        "hire_analyst",
        "dismiss_analyst",
      ]),
    );
    expect(names).not.toContain("raise_hand");
    expect(names).not.toContain("lower_hand");
    expect(names.filter((name) => ORDER_TOOLS.includes(name))).toEqual([
      "propose_order",
      "cancel_order",
    ]);
  });

  it("another agent: private messages, speak, both hands and its role's order tools, and no hiring or dismissing", () => {
    for (const agent of AGENTS.filter((candidate) => candidate.role !== "pm")) {
      const names = namesOf(agent.id);
      expect(names).toEqual(
        expect.arrayContaining([
          "send_private_message",
          "speak",
          "raise_hand",
          "lower_hand",
        ]),
      );
      expect(names.filter((name) => ORDER_TOOLS.includes(name))).toEqual(
        agent.role === "risk" ? ["sign_off"] : [],
      );
      expect(names).not.toContain("hire_analyst");
      expect(names).not.toContain("dismiss_analyst");
    }
    expect(team.builtInTools().length).toBeGreaterThan(0);
  });
});
