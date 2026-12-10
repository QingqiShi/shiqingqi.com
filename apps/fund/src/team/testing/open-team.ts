import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect } from "vitest";
import { fakeSourceProvider } from "#src/research/testing/fake-source-provider.ts";
import { LogsFolder } from "../logs-folder.ts";
import { ProcessMetricsLog } from "../process-metrics-log.ts";
import { analystAgent, fixedAgent, Roster } from "../roster.ts";
import { runnerEventLines } from "../runner-events.ts";
import type { TeamFolders } from "../team-folders.ts";
import { Team, type AgentSessionCall } from "../team.ts";
import { withRetries } from "../with-retries.ts";
import { DATE, FakeServer } from "./fake-server.ts";

export const pm = fixedAgent("pm");
export const risk = fixedAgent("risk");
export const tech = analystAgent({
  id: "analyst-tech",
  name: "Tech Analyst",
  brief: "Cover the tech names.",
});
export const health = analystAgent({
  id: "analyst-health",
  name: "Health Care Analyst",
  brief: "Cover the health care names.",
});

export type Use = (
  name: string,
  input?: Record<string, unknown>,
) => Promise<string>;
export type Script = (call: AgentSessionCall, use: Use) => Promise<string>;

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** Waits until `holds` returns true, which happens when another agent has acted. */
export async function until(holds: () => boolean): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (holds()) return;
    await sleep(5);
  }
  throw new Error("The condition the test waits for never became true.");
}

/** True when an entry with `body` is in the message log. */
export const inMessageLog = (body: string) =>
  server.entries.some((entry) => entry.body === body);

/** What each test starts with: a fresh team folder, a fake server and a roster with two analysts. */
export let folders: TeamFolders;
export let server: FakeServer;
export let roster: Roster;
let prompts: { agent: string; prompt: string }[];

/** Gives every test in the file a fresh team folder, server and roster, and an empty list of prompts. */
export function freshTeamEachTest(): void {
  beforeEach(() => {
    const root = mkdtempSync(path.join(tmpdir(), "team-test-"));
    folders = {
      root,
      research: path.join(root, "research"),
      files: path.join(root, "files"),
      logs: path.join(root, "logs"),
      private: path.join(root, "private"),
      workspace: path.join(root, "workspace"),
      agents: path.join(root, "agents"),
      agentHome: path.join(root, "agent-home"),
      hidden: [],
    };
    mkdirSync(folders.agents, { recursive: true });
    server = new FakeServer();
    prompts = [];
    roster = new Roster();
    roster.join(tech);
    roster.join(health);
  });

  afterEach(() => {
    rmSync(folders.root, { recursive: true, force: true });
  });
}

/** Clears the recorded prompts. */
export function clearPrompts(): void {
  prompts = [];
}

/** Replaces the test's roster with `next`, for the teams opened afterwards. */
export function replaceRoster(next: Roster): void {
  roster = next;
}

/** The prompts that the agent sessions of `agentId` were given, in order. */
export const promptsOf = (agentId: string) =>
  prompts
    .filter((given) => given.agent === agentId)
    .map((given) => given.prompt);

const meetingOn = () =>
  runnerEventLines(folders, DATE)
    .findLast((line) => /"event":"meeting_(start|end)"/.test(line))
    ?.includes("meeting_start") ?? false;

/** Opens a team on the team session, with each agent playing its script in `scripts` (an agent without a script writes nothing). When the team has settled, no meeting is on. */
export async function openTeam(
  scripts: Partial<Record<string, Script>>,
  afterTurn: (agentId: string) => Promise<void> = () => Promise.resolve(),
): Promise<Team> {
  const team = new Team({
    folders,
    roster,
    server,
    research: fakeSourceProvider({}),
    sessions: {
      run: (call) =>
        withRetries(
          call.agent.id,
          call.prompt,
          (prompt) => {
            prompts.push({ agent: call.agent.id, prompt });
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
            return (scripts[call.agent.id] ?? (() => Promise.resolve("")))(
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
      beforeCommand: (_agentId, command) => ({ start: Date.now(), command }),
      afterCommand: () => Promise.resolve(),
      afterTurn,
      hire: () => Promise.resolve(),
    },
    logs: new LogsFolder(
      { teamSessionId: undefined, must: () => Promise.resolve({}) },
      folders,
      pm.id,
      roster.nameOf,
      () => {},
    ),
    language: "en",
    metrics: new ProcessMetricsLog(DATE),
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
