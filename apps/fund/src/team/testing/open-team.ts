import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect } from "vitest";
import { fakeSourceProvider } from "#src/research/testing/fake-source-provider.ts";
import { OperationsLog } from "../operations-log.ts";
import { Records } from "../records.ts";
import { analystSeat, fixedSeat, Roster } from "../roster.ts";
import type { TeamFolders } from "../team-folders.ts";
import { Team, type SessionCall } from "../team.ts";
import { timelineLines } from "../timeline.ts";
import { withRetries } from "../with-retries.ts";
import { DATE, FakePlatform } from "./fake-platform.ts";

export const pm = fixedSeat("pm");
export const risk = fixedSeat("risk");
export const tech = analystSeat({
  id: "analyst-tech",
  name: "Tech Analyst",
  brief: "Cover the tech names.",
});
export const health = analystSeat({
  id: "analyst-health",
  name: "Health Care Analyst",
  brief: "Cover the health care names.",
});

export type Use = (
  name: string,
  input?: Record<string, unknown>,
) => Promise<string>;
export type Script = (call: SessionCall, use: Use) => Promise<string>;

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** Waits for what another seat does. */
export async function until(holds: () => boolean): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (holds()) return;
    await sleep(5);
  }
  throw new Error("What the test waits for did not come.");
}

/** True when an entry with `body` is on the record. */
export const onRecord = (body: string) =>
  platform.entries.some((entry) => entry.body === body);

/** What each test starts with: a fresh team folder, a fake platform and a roster with two analysts. */
export let folders: TeamFolders;
export let platform: FakePlatform;
export let roster: Roster;
let prompts: { seat: string; prompt: string }[];

/** Gives every test of the file a fresh folder, platform, roster and record of the prompts. */
export function freshTeamEachTest(): void {
  beforeEach(() => {
    const root = mkdtempSync(path.join(tmpdir(), "team-test-"));
    folders = {
      root,
      research: path.join(root, "research"),
      files: path.join(root, "files"),
      records: path.join(root, "records"),
      private: path.join(root, "private"),
      workspace: path.join(root, "workspace"),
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
}

/** Forgets the prompts given so far. */
export function clearPrompts(): void {
  prompts = [];
}

/** Puts `next` in place of the test's roster, for the teams opened after. */
export function replaceRoster(next: Roster): void {
  roster = next;
}

/** The prompts that the seat's sessions were given, in order. */
export const promptsOf = (seatId: string) =>
  prompts.filter((given) => given.seat === seatId).map((given) => given.prompt);

const meetingOn = () =>
  timelineLines(folders, DATE)
    .findLast((line) => /"event":"meeting_(start|end)"/.test(line))
    ?.includes("meeting_start") ?? false;

/** A team whose seats play `scripts` (a seat with none writes nothing), opened on the session. No meeting is on when it has settled. */
export async function openTeam(
  scripts: Partial<Record<string, Script>>,
  afterTurn: (seatId: string) => Promise<void> = () => Promise.resolve(),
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
      afterTurn,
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
  const settle = team.settle.bind(team);
  team.settle = async () => {
    await settle();
    expect(meetingOn()).toBe(false);
  };
  return team;
}
