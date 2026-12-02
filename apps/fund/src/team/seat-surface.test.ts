import { homedir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RUNNER_TOOL_INPUTS } from "#src/fund/runner/runner-tool-inputs.ts";
import { RESEARCH_TOOLS } from "#src/research/research-tools.ts";
import { fakeSourceProvider } from "#src/research/testing/fake-source-provider.ts";
import { seatDownLine } from "./down-seats.ts";
import { pmDownNote } from "./finish-day.ts";
import { OperationsLog } from "./operations-log.ts";
import { PlatformClient } from "./platform-client.ts";
import { Records } from "./records.ts";
import {
  didNotSpeak,
  FLOOR_LINE,
  handsLine,
  MEETING_ENDED,
  NO_HANDS,
  NO_MEETING,
  NOT_YOUR_FLOOR,
  noLongerWithFund,
} from "./room.ts";
import { analystSeat, Roster } from "./roster.ts";
import {
  longDate,
  openingMessage,
  playbookLine,
  resumeLine,
  seatResumeLine,
  EARLIER_HEADING,
  signOffRequest,
  signOffResult,
  unsignedLine,
  wrapUpLine,
  type Opened,
} from "./run-meeting.ts";
import { dismissedAnswer, hiredAnswer, joinedLine } from "./staffing.ts";
import { REPO_DIR, teamFolders } from "./team-folders.ts";
import { Team } from "./team.ts";
import { MEANWHILE } from "./turn-messages.ts";
import { failureReason, RETRY_LINE } from "./with-retries.ts";

/** What no seat may see: the owner, the repository, the site, any address, and anyone outside the team. */
const FORBIDDEN = [
  homedir(),
  REPO_DIR,
  path.basename(REPO_DIR),
  "shiqingqi",
  "qingqi.dev",
  "@",
  "trader",
];

/** The SDK takes zod 3 or zod 4 shapes; the seats' tools use zod 4 only. */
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

const hire = analystSeat({
  id: "analyst-semiconductors",
  name: "Semiconductors Analyst",
  brief:
    "Cover the chip makers and their suppliers. Bring me the two or three ideas you would put money behind.",
});
const roster = new Roster();
roster.join(hire);
roster.join(
  analystSeat({
    id: "analyst-banks",
    name: "Banks Analyst",
    brief: "Cover the banks.",
  }),
);
const SEATS = roster.seats;

const folders = teamFolders({});
const platform = new PlatformClient("http://platform.invalid", "not-a-secret");
const team = new Team({
  folders,
  roster,
  platform,
  research: fakeSourceProvider({}),
  sessions: {
    run: () => Promise.reject(new Error("No session runs in this test.")),
    stop: () => {},
  },
  files: {
    beforeCommand: (_seatId, command) => ({ start: Date.now(), command }),
    afterCommand: () => Promise.resolve(),
    afterTurn: () => Promise.resolve(),
    hire: () => Promise.resolve(),
  },
  records: new Records(platform, folders, "pm", roster.nameOf, () => {}),
  language: "zh",
  operations: new OperationsLog("2026-11-25"),
  log: () => {},
});

/**
 * Every tool name the program has ever given a seat or keeps for itself.
 * Only names with an underscore count: recommend and challenge are also
 * plain words of the prompts.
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
  "send_message",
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

const opened: Opened = {
  meeting: { id: "00000000-0000-4000-8000-000000000000", date: "2026-11-25" },
  resumed: true,
  deposit: { amountUsd: 25_000, gbpAmount: 20_000, gbpUsd: 1.25 },
  abandoned: [{ date: "2026-11-24" }],
  unrecordedOrders: [
    { id: "o1", symbol: "AAPL", side: "buy", through: "2026-11-25" },
  ],
  expiredOrders: [{ id: "o2", symbol: "MSFT", side: "sell" }],
  waitingOrders: [
    {
      id: "o6",
      symbol: "AAPL",
      side: "buy",
      quantity: 1,
      limitPrice: 200,
      proposedOn: "2026-11-24",
    },
  ],
  reminders: Object.fromEntries(
    SEATS.map((seat) => [
      seat.id,
      [{ dueOn: "2026-11-25", body: "Check the filing.", createdBy: seat.id }],
    ]),
  ),
  waitingSplits: [
    {
      symbol: "NVDA",
      date: "2026-11-20",
      numerator: 4,
      denominator: 1,
      sharesBefore: 10,
      sharesAfter: 40,
    },
  ],
  fetchFailures: [{ symbol: "AAPL" }],
  buysOutsideUniverse: [
    {
      id: "o5",
      symbol: "OLDC",
      quantity: 2,
      limitPrice: 40,
      validUntil: "2026-11-27",
    },
  ],
  restoredFiles: [
    { path: "playbook.md", seat: "pm" },
    { path: "private/pm/notes.md", seat: "pm" },
  ],
  team: SEATS.map(({ id, role, name, brief }) => ({ id, role, name, brief })),
  formerAnalysts: [],
};

/** What the program says to the seats; the playbook's text is the team's, not the program's. */
const MESSAGES = [
  longDate("2026-11-25"),
  openingMessage(opened, roster, playbookLine(folders.files)),
  resumeLine({ floor: SEATS.at(-1)?.id }, roster),
  seatResumeLine({ floor: undefined }),
  EARLIER_HEADING,
  wrapUpLine(folders.files, "2026-11-25"),
  signOffRequest([{ id: "o3", symbol: "AAPL" }]),
  signOffResult({ orders: [] }),
  RETRY_LINE,
  joinedLine(hire),
  hiredAnswer(hire),
  hiredAnswer(hire, false),
  dismissedAnswer(hire),
  noLongerWithFund(hire),
  ...SEATS.map((seat) =>
    seatDownLine(
      seat,
      failureReason(
        `error_during_execution: spawn failed in ${path.join(REPO_DIR, "node_modules")} for ${path.join(homedir(), ".claude")}`,
      ),
      3,
    ),
  ),
  pmDownNote("error_during_execution: no answer"),
  unsignedLine([
    { id: "o4", symbol: "AAPL", side: "buy", quantity: 3, limitPrice: 210 },
  ]),
  FLOOR_LINE,
  MEANWHILE,
  MEETING_ENDED,
  handsLine(SEATS.map((seat) => seat.name)),
  ...SEATS.map(didNotSpeak),
  NO_HANDS,
  NO_MEETING,
  NOT_YOUR_FLOOR,
].join("\n");

const ORDER_TOOLS = ["propose_order", "cancel_order", "sign_off"];
const namesOf = (seatId: string) =>
  team.toolsOf(seatId).map((seatTool) => seatTool.name);

describe.each(SEATS.map((seat) => seat.id))("what %s sees", (seatId) => {
  const tools = team.toolsOf(seatId);
  const own = new Set(tools.map((seatTool) => seatTool.name));

  it("names no owner, repository, site or address", () => {
    const surface = [
      team.promptOf(seatId),
      ...tools.flatMap((seatTool) => [seatTool.name, seatTool.description]),
    ].join("\n");
    for (const mark of FORBIDDEN) {
      expect(surface.toLowerCase()).not.toContain(mark.toLowerCase());
    }
  });

  it("names no tool that the seat does not have", () => {
    const read = [
      team.promptOf(seatId),
      ...tools.map((seatTool) => seatTool.description),
    ].join("\n");
    expect(namedTools(read, own)).toEqual([]);
  });

  it("gives every tool an input that converts to JSON schema as the tool server does", () => {
    for (const seatTool of tools) {
      expect(() =>
        z.toJSONSchema(z.object(zodShape(seatTool.inputSchema)), {
          io: "input",
        }),
      ).not.toThrow();
    }
  });

  it("lets the session call exactly its tools and the agent process's own", () => {
    const seat = SEATS.find((candidate) => candidate.id === seatId);
    if (seat === undefined) throw new Error(seatId);
    expect(team.allowedTools(seat).toSorted()).toEqual(
      [
        ...[...own].map((name) => `mcp__fund__${name}`),
        ...team.builtInTools(),
      ].toSorted(),
    );
  });

  it("gives no tool that returns the record of a meeting", () => {
    const allowed = new Set([
      "bash",
      "get_data",
      "get_status",
      "set_reminder",
      "cancel_reminder",
      "correct_data",
      ...ORDER_TOOLS,
      "send_message",
      "speak",
      "raise_hand",
      "lower_hand",
      "hire_analyst",
      "dismiss_analyst",
    ]);
    expect([...own].filter((name) => !allowed.has(name))).toEqual([]);
  });
});

describe("the messages of the program", () => {
  it("name no one outside the team, and no folder of the host", () => {
    expect(MESSAGES.toLowerCase()).not.toContain("trader");
    for (const mark of [homedir(), REPO_DIR, path.basename(REPO_DIR)]) {
      expect(MESSAGES).not.toContain(mark);
    }
  });

  it("name only tools that every seat has, but the refusals of the hands", () => {
    const everySeat = new Set(
      SEATS.map((seat) => namesOf(seat.id)).reduce((common, names) =>
        common.filter((name) => names.includes(name)),
      ),
    );
    expect(namedTools(MESSAGES, everySeat)).toEqual([]);
  });
});

describe("the tools of each seat", () => {
  it("the chair: messages, speak, its order tools, hiring and letting go, and no hands", () => {
    const names = namesOf(roster.chair().id);
    expect(names).toEqual(
      expect.arrayContaining([
        "send_message",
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

  it("another seat: messages, speak, both hands and its role's order tools, and no hiring or letting go", () => {
    for (const seat of SEATS.filter((candidate) => candidate.role !== "pm")) {
      const names = namesOf(seat.id);
      expect(names).toEqual(
        expect.arrayContaining([
          "send_message",
          "speak",
          "raise_hand",
          "lower_hand",
        ]),
      );
      expect(names.filter((name) => ORDER_TOOLS.includes(name))).toEqual(
        seat.role === "risk" ? ["sign_off"] : [],
      );
      expect(names).not.toContain("hire_analyst");
      expect(names).not.toContain("dismiss_analyst");
    }
    expect(team.builtInTools().length).toBeGreaterThan(0);
  });
});
