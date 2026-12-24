import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { RESEARCH_TOOLS } from "#src/research/research-tools.ts";
import { fakeSourceProvider } from "#src/research/testing/fake-source-provider.ts";
import { BROWSER_SERVERS, browserTools } from "./browser-server.ts";
import { failedChecks, pmUnavailableNote } from "./finish-day.ts";
import type { OpeningFacts } from "./load-opening-facts.ts";
import { LogsFolder } from "./logs-folder.ts";
import { ProcessMetricsLog } from "./process-metrics-log.ts";
import { sessionWorkNote, WORK_HEADING } from "./resume-line.ts";
import { Roster } from "./roster.ts";
import {
  dateTimeLine,
  openingMessage,
  RESUME_LINE,
  EARLIER_HEADING,
} from "./run-team-session.ts";
import { screenParagraphs } from "./screen-paragraphs.ts";
import { ServerClient } from "./server-client.ts";
import {
  SUBAGENT_DENIED,
  SUBAGENT_FUND_TOOLS,
  subagents,
} from "./subagents.ts";
import { teamFolders } from "./team-folders.ts";
import { Team } from "./team.ts";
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

const roster = new Roster();
const pm = roster.pm();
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
  },
  logs: new LogsFolder(server, folders, pm.id, roster.nameOf, () => {}),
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
  "propose_order",
  "sign_off",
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
  "preview_summary",
  "look_at_page",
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
  uncasedHoldings: ["INITECH"],
  casesWithoutConclusion: ["ACME"],
  previousSessionBegan: "2026-11-24T13:15:00Z",
  moves: {
    fromClose: "2026-11-21",
    toClose: "2026-11-24",
    sp500Pct: 0.4,
    stocks: [{ symbol: "ACME", held: true, decision: "own", movePct: -6.2 }],
  },
  heldViews: [{ name: "kiosk-demand", confidence: 0.6 }],
  viewsDue: [
    { id: "w1", name: "kiosk-demand", version: 1, checkOn: "2026-11-24" },
  ],
  signalsDue: [
    {
      name: "kiosk-demand",
      signal: "Kiosk orders fall two quarters running",
      checkBy: "2026-11-24",
    },
  ],
  proofDue: [{ id: "c1", symbol: "ACME", version: 2, proofBy: "2026-11-24" }],
  wrongIfDue: [
    { symbol: "ACME", condition: "Backlog falls", checkBy: "2026-11-24" },
  ],
  waitingForDue: [
    { symbol: "GLOBX", condition: "Price below 40", checkBy: "2026-11-24" },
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
  openingMessage(
    facts,
    await screenParagraphs(
      { criteria: null, lists: null },
      { dir: "/nonexistent", ranAt: new Date("2026-11-25T13:15:00Z") },
    ),
    new Date("2026-11-25T13:15:00Z"),
    ["thesis.md has been set back to an earlier version."],
  ),
  ...failedChecks({
    cash: {
      pct: 38.5,
      asOfClose: "2026-11-24",
      needsView: true,
      viewCheckOn: null,
    },
    screenHasConditions: false,
    hasSummary: false,
  }),
]
  .map((part) => (typeof part === "string" ? part : part.line))
  .join("\n");

/** What the runner says to the PM in any session. */
const MESSAGES = [
  dateTimeLine(new Date("2026-11-28T14:00:00Z")),
  RESUME_LINE,
  EARLIER_HEADING,
  WORK_HEADING,
  sessionWorkNote({
    placed: [
      {
        id: "o1",
        symbol: "ACME",
        side: "buy",
        quantity: 3,
        limitPrice: 21,
        status: "open",
      },
    ],
    cancelled: [],
    remindersSet: [],
    remindersCancelled: [],
  }),
  RETRY_LINE,
  failureReason("error_during_execution: spawn failed"),
  pmUnavailableNote("error_during_execution: no answer", "en"),
  pmUnavailableNote("error_during_execution: no answer", "zh"),
].join("\n");

const tools = team.toolsOf(pm.id);
const own = new Set(tools.map((agentTool) => agentTool.name));

describe("what the portfolio manager sees", () => {
  it("names no tool that the portfolio manager does not have", () => {
    const read = [
      team.promptOf(),
      ...tools.map((agentTool) => agentTool.description),
      PM_MESSAGES,
      MESSAGES,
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

  it("lets the agent session call exactly its tools, its browser and the built-in tools of the Claude Agent SDK, the Agent tool for sub-agents included", () => {
    expect(team.allowedTools(pm).toSorted()).toEqual(
      [
        ...[...own].map((name) => `mcp__fund__${name}`),
        ...team.builtInTools(),
        ...Object.values(BROWSER_SERVERS).flatMap(browserTools),
      ].toSorted(),
    );
    expect(team.builtInTools()).toContain("Agent");
  });

  it("gives the portfolio manager its work tools and no tool for meetings, messages, hiring or sign-offs", () => {
    expect([...own].toSorted()).toEqual(
      [
        "bash",
        "get_data",
        "get_status",
        "get_orders",
        "get_trade_log",
        "get_reminders",
        "set_reminder",
        "cancel_reminder",
        "get_investor_notes",
        "get_cases",
        "get_views",
        "get_cash_views",
        "get_scoreboard",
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
        "get_screen",
        "write_summary",
        "look_at_page",
      ].toSorted(),
    );
  });
});

describe("the sub-agents", () => {
  const defined = subagents({ subagent: "haiku" });

  it("are the researcher and the bear case, on the preset's sub-agent model", () => {
    expect(Object.keys(defined).toSorted()).toEqual([
      "bear-case",
      "researcher",
    ]);
    for (const subagent of Object.values(defined)) {
      expect(subagent.model).toBe("haiku");
    }
  });

  it("may call only the web search, a scenario's stand-ins and get_data, so that they read none of the portfolio manager's records and find their own evidence", () => {
    for (const subagent of Object.values(defined)) {
      expect((subagent.tools ?? []).toSorted()).toEqual(
        [
          "WebSearch",
          ...["WebSearch", "WebFetch", "get_data"].map(
            (name) => `mcp__fund__${name}`,
          ),
        ].toSorted(),
      );
    }
    expect([...SUBAGENT_FUND_TOOLS].toSorted()).toEqual(
      ["WebSearch", "WebFetch", "get_data"].toSorted(),
    );
  });

  it("each browse in a browser of their own, without the tools that run code or send files from outside the sandbox", () => {
    const browsing = subagents(
      { subagent: "haiku" },
      { command: "browser-command" },
    );
    const servers = Object.values(browsing).map(
      ({ tools = [], disallowedTools, mcpServers }) => {
        const [server] = Object.keys(
          z.record(z.string(), z.unknown()).parse(mcpServers?.[0]),
        );
        expect(
          tools.filter((name) => name.includes("browser")).toSorted(),
        ).toEqual(browserTools(server).toSorted());
        expect(disallowedTools).toContain(
          `mcp__${server}__browser_run_code_unsafe`,
        );
        return server;
      },
    );
    expect(new Set([BROWSER_SERVERS.pm, ...servers]).size).toBe(3);
    expect(browserTools(BROWSER_SERVERS.pm)).not.toEqual(
      expect.arrayContaining([
        expect.stringMatching(/run_code|file_upload|browser_drop/),
      ]),
    );
  });

  it("name in their prompts and in the refusal no tool that they cannot call", () => {
    const allowed = new Set(SUBAGENT_FUND_TOOLS);
    const read = [
      ...Object.values(defined).flatMap((subagent) => [
        subagent.prompt,
        subagent.description,
      ]),
      SUBAGENT_DENIED,
    ].join("\n");
    expect(namedTools(read, allowed)).toEqual([]);
  });
});
