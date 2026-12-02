import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeSourceProvider } from "#src/research/testing/fake-source-provider.ts";
import { cutOffMeeting } from "./cut-off-meeting.ts";
import { seatDownLine } from "./down-seats.ts";
import { pmDownNote } from "./finish-day.ts";
import { OperationsLog } from "./operations-log.ts";
import { Records } from "./records.ts";
import { FLOOR_LINE, handsLine, MEETING_ENDED, NO_HANDS } from "./room.ts";
import { analystSeat, fixedSeat, Roster } from "./roster.ts";
import {
  finishDay,
  interruptMeeting,
  PmDownError,
  wrapUpLine,
} from "./run-meeting.ts";
import { SeatMarks } from "./seat-marks.ts";
import {
  signOffRequest,
  signOffResult,
  unsignedLine,
} from "./sign-off-request.ts";
import type { TeamFolders } from "./team-folders.ts";
import { Team, type SessionCall } from "./team.ts";
import { DATE, FakePlatform, MEETING } from "./testing/fake-platform.ts";
import { timelineLines } from "./timeline.ts";
import { atWorkLine } from "./turn-messages.ts";
import { UsageReport } from "./usage-report.ts";
import { RETRY_LINE, SessionFailure, withRetries } from "./with-retries.ts";

const SIGN_OFF = signOffRequest([]).split("\n\n")[0];
const SIGN_OFF_RESULT = signOffResult([]).split("\n\n")[0];

const pm = fixedSeat("pm");
const risk = fixedSeat("risk");
const tech = analystSeat({
  id: "analyst-tech",
  name: "Tech Analyst",
  brief: "Cover the tech names.",
});
const health = analystSeat({
  id: "analyst-health",
  name: "Health Care Analyst",
  brief: "Cover the health care names.",
});

type Use = (name: string, input?: Record<string, unknown>) => Promise<string>;
type Script = (call: SessionCall, use: Use) => Promise<string>;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

let folders: TeamFolders;
let platform: FakePlatform;
let prompts: { seat: string; prompt: string }[];
let roster: Roster;

beforeEach(() => {
  const root = mkdtempSync(path.join(tmpdir(), "team-test-"));
  folders = {
    root,
    research: path.join(root, "research"),
    files: path.join(root, "files"),
    records: path.join(root, "records"),
    private: path.join(root, "private"),
    seats: path.join(root, "seats"),
    agentHome: path.join(root, "agent-home"),
    hidden: [],
  };
  mkdirSync(folders.seats, { recursive: true });
  platform = new FakePlatform();
  prompts = [];
  roster = new Roster();
  roster.join(tech);
  roster.join(health);
});

afterEach(() => {
  rmSync(folders.root, { recursive: true, force: true });
});

async function openTeam(
  scripts: Partial<Record<string, Script>>,
): Promise<Team> {
  const team = new Team({
    folders,
    roster,
    platform,
    research: fakeSourceProvider({}),
    sessions: {
      run: (call) =>
        withRetries(
          call.seat.id,
          call.prompt,
          (prompt) => {
            prompts.push({ seat: call.seat.id, prompt });
            const use: Use = async (
              name,
              input: Record<string, unknown> = {},
            ) => {
              const found = call.tools.find((given) => given.name === name);
              if (!found) throw new Error(`No tool ${name}.`);
              const result = await found.handler(input, {});
              return result.content
                .map((part) => (part.type === "text" ? part.text : ""))
                .join("");
            };
            return (scripts[call.seat.id] ?? (() => Promise.resolve("")))(
              { ...call, prompt },
              use,
            );
          },
          {
            pauses: [0, 0],
            wait: () => Promise.resolve(),
            stopped: () => undefined,
            afterFailedAttempt: call.afterFailedAttempt,
          },
        ),
      stop: () => {},
    },
    files: {
      beforeCommand: (_seatId, command) => ({ start: Date.now(), command }),
      afterCommand: () => Promise.resolve(),
      afterTurn: () => Promise.resolve(),
      hire: () => Promise.resolve(),
    },
    records: new Records(
      { meetingId: undefined, must: () => Promise.resolve({}) },
      folders,
      pm.id,
      roster.nameOf,
      () => {},
    ),
    language: "en",
    operations: new OperationsLog(DATE),
    log: () => {},
  });
  await team.open();
  return team;
}

const savedMarks = () => new SeatMarks(folders, DATE, MEETING).load();

/** The end of the session, with the minutes file that `minutes` gives, by default none. */
const finish = (
  team: Team,
  minutes: () => string | undefined = () => undefined,
) =>
  finishDay(
    {
      seats: team,
      platform,
      folders,
      roster,
      usage: new UsageReport(),
      log: () => {},
      readMinutes: () => Promise.resolve(minutes()),
    },
    DATE,
  );

const seen = (positions: number[], orders: string[], decisions: string[]) => ({
  positions: new Set(positions),
  orders: new Set(orders),
  decisions: new Set(decisions),
});

const promptsOf = (seatId: string) =>
  prompts.filter((given) => given.seat === seatId).map((given) => given.prompt);

describe("Team", () => {
  it("counts nothing as shown or started for a turn whose session never ran", async () => {
    platform.entries.push({
      position: 1,
      seat: health.id,
      kind: "message",
      toSeats: [pm.id],
      toEveryone: false,
      body: "[msg-to-pm]",
    });
    const team = await openTeam({
      [tech.id]: () => Promise.reject(new Error("boom")),
    });
    team.beforeTurn(pm.id, () => sleep(30));
    team.begin(pm.id, "[opening]");
    team.begin(tech.id, "[go]");
    await expect(team.settle()).rejects.toThrow("boom");
    expect(promptsOf(pm.id)).toEqual([]);
    const marks = savedMarks();
    expect(marks.started.has(pm.id)).toBe(false);
    expect(marks.seen.get(pm.id)?.positions.has(1)).not.toBe(true);

    prompts = [];
    const resumed = await openTeam({});
    expect(resumed.started(pm.id)).toBe(false);
    resumed.begin(pm.id, "[opening]");
    await resumed.settle();
    expect(promptsOf(pm.id)[0]).toContain("[msg-to-pm]");
    expect(savedMarks().started.has(pm.id)).toBe(true);
  });

  it("stops the day when a turn that holds the floor fails, and the timeline keeps the meeting it cut off", async () => {
    const team = await openTeam({
      [pm.id]: async (_, use) => {
        await use("speak", { message: "[p1]", next: tech.id });
        return "";
      },
      [tech.id]: (call) =>
        call.prompt.includes(FLOOR_LINE)
          ? Promise.reject(new Error("floor boom"))
          : Promise.resolve(""),
    });
    team.begin(pm.id, "[opening]");
    await expect(team.settle()).rejects.toThrow("floor boom");
    expect(cutOffMeeting(timelineLines(folders, DATE), MEETING)).toEqual({
      floor: tech.id,
    });
  });

  it("answers a refusal of the platform, and stops the day when it does not answer", async () => {
    let refused = "";
    const team = await openTeam({
      [tech.id]: async (_, use) => {
        refused = await use("get_status");
        platform.status = "throw";
        await use("get_status").catch(() => "");
        return "carry on";
      },
    });
    platform.status = "refuse";
    team.begin(tech.id, "[go]");
    await expect(team.settle()).rejects.toThrow("does not answer get_status");
    expect(refused).toContain("busy");
  });

  it("on a resume, gives each seat only the messages, orders and decisions of the session it was not shown, and nothing for a proposal of an earlier session", async () => {
    platform.entries = [1, 2].map((position) => ({
      position,
      seat: pm.id,
      kind: "message",
      toSeats: [tech.id],
      toEveryone: false,
      body: `[msg-${String(position)}]`,
    }));
    platform.orders = [
      { id: "o0", meetingId: "meeting-0", status: "proposed", signedBy: null },
      { id: "o1", status: "proposed", signedBy: null },
      { id: "o2", status: "approved", signedBy: risk.id },
      { id: "o3", status: "vetoed", signedBy: risk.id },
    ];
    await new SeatMarks(folders, DATE, MEETING).save({
      seen: new Map([
        [risk.id, seen([], ["o1"], [])],
        [pm.id, seen([1, 2], [], ["o3"])],
        [tech.id, seen([1], [], [])],
      ]),
      started: new Set([pm.id, risk.id, tech.id, health.id]),
    });
    const team = await openTeam({});
    await team.settle();
    await team.closed("closed");
    expect(promptsOf(risk.id)).toEqual([]);
    expect(promptsOf(tech.id)).toHaveLength(1);
    expect(promptsOf(tech.id)[0]).toContain("[msg-2]");
    expect(promptsOf(tech.id)[0]).not.toContain("[msg-1]");
    expect(promptsOf(pm.id)).toHaveLength(1);
    expect(promptsOf(pm.id)[0]).toContain(SIGN_OFF_RESULT);
    expect([...(savedMarks().seen.get(pm.id)?.decisions ?? [])]).toEqual([
      "o2",
      "o3",
    ]);

    platform.orders.push({ id: "o4", status: "proposed", signedBy: null });
    prompts = [];
    await (await openTeam({})).settle();
    expect(promptsOf(pm.id)).toEqual([]);
    expect(promptsOf(risk.id)).toHaveLength(1);
    expect(promptsOf(risk.id)[0]).toContain(SIGN_OFF);
    expect(promptsOf(risk.id)[0]).toContain('"o4"');
  });

  it("answers at once in a one-seat run that the colleague called on is not there", async () => {
    let answered = "";
    const team = await openTeam({
      [pm.id]: async (_, use) => {
        answered = await use("speak", { message: "[p1]", next: tech.id });
        return "";
      },
    });
    await team.soloTurn(pm.id, "[solo]");
    expect(answered).toContain(`${tech.name} could not answer just now.`);
    expect(answered).toContain(NO_HANDS);
  });

  it("waits for a seat that heard the chair until it was shown the colleague's speech", async () => {
    let answered = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          answered = await use("speak", { message: "[p1]", next: tech.id });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes(FLOOR_LINE)) {
          await use("speak", { message: "[t1]" });
        }
        return "";
      },
      [health.id]: async (call, use) => {
        if (call.prompt.includes("[t1]")) {
          await use("raise_hand");
          return "";
        }
        while (!platform.entries.some((entry) => entry.body === "[t1]")) {
          await sleep(5);
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(answered).toContain(`${tech.name}: [t1]`);
    expect(answered).toContain(handsLine([health.name]));
  });

  it("answers a speak that waits when the chair's turn ends, and speaks again after", async () => {
    let pending: Promise<string> | undefined;
    let later = "";
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          pending = use("speak", { message: "[p1]", next: tech.id });
          return "";
        }
        if (call.prompt.includes("[again]")) {
          later = await use("speak", { message: "[p2]" });
        }
        return "";
      },
      [tech.id]: async (call) => {
        if (call.prompt.includes(FLOOR_LINE)) await sleep(30);
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(await pending).toBe(MEETING_ENDED);
    team.give(pm.id, "[again]");
    await team.settle();
    expect(later).toContain(NO_HANDS);
  });

  it("tells the portfolio manager, with a message, which other analysts are still at work", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("send_message", {
            to: [tech.id, health.id],
            message: "[go]",
          });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes("[go]")) {
          await sleep(20);
          await use("send_message", { to: [pm.id], message: "[t]" });
        }
        return "";
      },
      [health.id]: async (call, use) => {
        if (!call.prompt.includes("[go]")) return "";
        for (let i = 0; i < 400; i++) {
          if (promptsOf(pm.id).some((prompt) => prompt.includes("[t]"))) break;
          await sleep(5);
        }
        await sleep(20);
        await use("send_message", { to: [pm.id], message: "[h]" });
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    const withTech = promptsOf(pm.id).find((prompt) => prompt.includes("[t]"));
    const withHealth = promptsOf(pm.id).find((prompt) =>
      prompt.includes("[h]"),
    );
    expect(withTech).toContain(atWorkLine([health.name]));
    expect(withHealth).toContain(atWorkLine([]));
    expect(promptsOf(tech.id).join("\n")).not.toContain("at work");
  });

  it("runs a failed turn again in the same session, and the team sees one turn", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt === RETRY_LINE) return "done";
        if (!call.prompt.includes("[opening]")) return "";
        await use("send_message", { to: [tech.id], message: "[go]" });
        await use("propose_order", {
          symbol: "AAPL",
          side: "buy",
          quantity: 3,
          limitPrice: 210,
          validUntil: DATE,
          unfilledPlan: "",
          rationale: "",
        });
        throw new SessionFailure("error_during_execution: overloaded", "s-1");
      },
    });
    team.begin(pm.id, "[opening]");
    await team.settle();
    expect(promptsOf(pm.id)).toHaveLength(2);
    expect(promptsOf(pm.id)[1]).toBe(RETRY_LINE);
    expect(platform.orders).toHaveLength(1);
    expect(promptsOf(tech.id)).toHaveLength(1);
    expect(promptsOf(risk.id)).toHaveLength(1);
    expect(promptsOf(risk.id)[0]).toContain(SIGN_OFF);
    expect(
      platform.entries.filter((entry) => entry.body === "[go]"),
    ).toHaveLength(1);
    expect(team.unsolved()).toEqual([]);
  });

  it("leaves a colleague that fails every attempt to the portfolio manager, whose message alone starts its next turn", async () => {
    const reason = "error_during_execution: no answer";
    const team = await openTeam({
      [tech.id]: (call) =>
        call.prompt.includes("[pm-retry]")
          ? Promise.resolve("back")
          : Promise.reject(new SessionFailure(reason, undefined)),
      [health.id]: async (call, use) => {
        if (call.prompt.includes("[go-h]")) {
          await use("send_message", { to: [tech.id], message: "[h-msg]" });
        }
        return "";
      },
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[nudge]")) {
          await use("send_message", { to: [tech.id], message: "[pm-retry]" });
        }
        return "";
      },
    });
    team.begin(tech.id, "[go-t]");
    await team.settle();
    expect(promptsOf(tech.id)).toHaveLength(3);
    expect(team.unsolved()).toEqual([{ seatId: tech.id, reason }]);
    expect(
      promptsOf(pm.id).filter((prompt) =>
        prompt.includes(seatDownLine(tech, reason, 3)),
      ),
    ).toHaveLength(1);

    team.give(health.id, "[go-h]");
    await team.settle();
    expect(promptsOf(health.id)).toHaveLength(1);
    expect(promptsOf(tech.id)).toHaveLength(3);

    team.give(pm.id, "[nudge]");
    await team.settle();
    expect(promptsOf(tech.id)).toHaveLength(4);
    expect(promptsOf(tech.id)[3]).toContain("[h-msg]");
    expect(promptsOf(tech.id)[3]).toContain("[go-t]");
    expect(team.unsolved()).toEqual([]);
  });

  it("interrupts the day, and does not close it, when the portfolio manager fails every attempt", async () => {
    let techDone = false;
    const team = await openTeam({
      [pm.id]: () =>
        Promise.reject(
          new SessionFailure("error_during_execution: down", "s-pm"),
        ),
      [tech.id]: async () => {
        await sleep(20);
        techDone = true;
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    team.begin(tech.id, "[go]");
    const error = await finish(team).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(PmDownError);
    expect(techDone).toBe(true);
    expect(promptsOf(pm.id).slice(1)).toEqual([RETRY_LINE, RETRY_LINE]);
    expect(platform.closed).toBeUndefined();

    await interruptMeeting(
      {
        platform,
        records: new Records(platform, folders, pm.id, roster.nameOf, () => {}),
        log: () => {},
        language: "zh",
      },
      pm.id,
      error,
    );
    expect(platform.interruptNote).toBe(
      pmDownNote("error_during_execution: down", "zh"),
    );
  });

  it("tells the portfolio manager once, when the day is quiet, of an order that the risk officer has not answered", async () => {
    const order = {
      id: "o1",
      symbol: "AAPL",
      side: "buy",
      quantity: 3,
      limitPrice: 210,
    };
    platform.orders = [{ ...order, status: "proposed", signedBy: null }];
    const team = await openTeam({});
    await finish(team);
    expect(promptsOf(risk.id)[0]).toContain(SIGN_OFF);
    expect(
      promptsOf(pm.id).filter((prompt) =>
        prompt.includes(unsignedLine([order])),
      ),
    ).toHaveLength(1);
    expect(platform.closed?.minutes).toBeNull();
  });

  it("ends a session with minutes as soon as no one has work left", async () => {
    const team = await openTeam({});
    team.begin(pm.id, "[opening]");
    await finish(team, () => "Nothing to do today.");
    expect(
      promptsOf(pm.id).filter((prompt) =>
        prompt.includes("No one has work left"),
      ),
    ).toEqual([]);
    expect(platform.closed?.minutes).toBe("Nothing to do today.");
  });

  it("reminds the portfolio manager once of the minutes, then ends the session without them", async () => {
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes(wrapUpLine(folders.files, DATE))) {
          await use("send_message", { to: [tech.id], message: "[one more]" });
        }
        return "";
      },
      [tech.id]: async (call, use) => {
        if (call.prompt.includes("[one more]")) {
          await use("send_message", { to: [pm.id], message: "[done]" });
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    await finish(team);
    expect(
      promptsOf(pm.id).filter((prompt) =>
        prompt.includes(wrapUpLine(folders.files, DATE)),
      ),
    ).toHaveLength(1);
    expect(promptsOf(tech.id).at(-1)).toContain("[one more]");
    expect(platform.closed?.minutes).toBeNull();
  });

  it("runs and closes a day with no analysts on the team", async () => {
    roster = new Roster();
    const team = await openTeam({
      [pm.id]: async (call, use) => {
        if (call.prompt.includes("[opening]")) {
          await use("send_message", { to: [risk.id], message: "[pm-to-risk]" });
        }
        return "";
      },
      [risk.id]: async (call, use) => {
        if (call.prompt.includes("[pm-to-risk]")) {
          await use("send_message", { to: [pm.id], message: "[risk-to-pm]" });
        }
        return "";
      },
    });
    team.begin(pm.id, "[opening]");
    team.begin(risk.id, "[go]");
    await finish(team);
    expect(
      promptsOf(pm.id).find((prompt) => prompt.includes("[risk-to-pm]")),
    ).toContain(atWorkLine([]));
    expect(platform.closed).toEqual({ minutes: null, unsolved: [] });
  });
});
