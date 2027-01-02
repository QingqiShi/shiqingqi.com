import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { defaultValues } from "@tuja/agent-harness/default-values";
import { afterEach, beforeEach } from "vitest";
import { fakeSourceProvider } from "#src/research/testing/fake-source-provider.ts";
import { LogsFolder } from "../logs-folder.ts";
import { ProcessMetricsLog } from "../process-metrics-log.ts";
import { pmAgent, Roster } from "../roster.ts";
import type { TeamFolders } from "../team-folders.ts";
import { Team, type AgentSessionCall } from "../team.ts";
import { withRetries } from "../with-retries.ts";
import { DATE, FakeServer } from "./fake-server.ts";

export const pm = pmAgent();

export type Use = (
  name: string,
  input?: Record<string, unknown>,
) => Promise<string>;
export type Script = (call: AgentSessionCall, use: Use) => Promise<string>;

export const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** Waits until `holds` returns true. */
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

/** What each test starts with: a fresh team folder, a fake server and the roster. */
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
      browser: path.join(root, "browser"),
      formerTeam: path.join(root, "former-team"),
      hidden: [],
    };
    mkdirSync(folders.agents, { recursive: true });
    server = new FakeServer();
    prompts = [];
    roster = new Roster();
  });

  afterEach(() => {
    rmSync(folders.root, { recursive: true, force: true });
  });
}

/** Clears the recorded prompts. */
export function clearPrompts(): void {
  prompts = [];
}

/** The prompts that the agent sessions of `agentId` were given, in order. */
export const promptsOf = (agentId: string) =>
  prompts
    .filter((given) => given.agent === agentId)
    .map((given) => given.prompt);

/** Opens a team on the team session, with each agent playing its script in `scripts` (an agent without a script writes nothing). `extra` is the `extra` that each tool call gets. */
export async function openTeam(
  scripts: Partial<Record<string, Script>>,
  afterTurn: (agentId: string) => Promise<void> = () => Promise.resolve(),
  extra: object = {},
): Promise<Team> {
  const team = new Team({
    folders,
    roster,
    server,
    research: fakeSourceProvider({}),
    values: defaultValues("fund-pm"),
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
              const result = await found.handler(input, extra);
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
    },
    logs: new LogsFolder(
      { teamSessionId: undefined, must: () => Promise.resolve({}) },
      folders,
      pm.id,
      roster.nameOf,
      () => {},
    ),
    metrics: new ProcessMetricsLog(DATE),
    log: () => {},
  });
  await team.open();
  return team;
}
