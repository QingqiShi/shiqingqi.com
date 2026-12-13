import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  messageLogFile,
  LogsFolder,
  type TeamSessionMessageLog,
} from "./logs-folder.ts";
import { teamFolders, type TeamFolders } from "./team-folders.ts";

type TeamSession = TeamSessionMessageLog["teamSession"];
type Entry = TeamSessionMessageLog["entries"][number];

const readInput = z.object({
  teamSessionId: z.string(),
  after: z.number().optional(),
});

/** The server's team sessions and message logs in memory, noting each read of a message log. */
class Server {
  teamSessionId: string | undefined;
  readonly teamSessions: TeamSession[] = [];
  readonly entries = new Map<string, Entry[]>();
  readonly reads: z.infer<typeof readInput>[] = [];

  add(teamSessionId: string, entry: Omit<Entry, "position">): void {
    const entries = this.entries.get(teamSessionId) ?? [];
    entries.push({ ...entry, position: entries.length + 1 });
    this.entries.set(teamSessionId, entries);
  }

  messageLog(teamSessionId: string): TeamSessionMessageLog {
    const teamSession = this.teamSessions.find(
      ({ id }) => id === teamSessionId,
    );
    if (teamSession === undefined)
      throw new Error(`No team session ${teamSessionId}.`);
    return { teamSession, entries: this.entries.get(teamSessionId) ?? [] };
  }

  must = (tool: string, input: unknown): Promise<unknown> => {
    if (tool === "list_team_sessions") {
      return Promise.resolve({ teamSessions: this.teamSessions });
    }
    if (tool === "read_message_log") {
      const read = readInput.parse(input);
      this.reads.push(read);
      const { teamSession, entries } = this.messageLog(read.teamSessionId);
      return Promise.resolve({
        teamSession,
        entries: entries.filter(({ position }) => position > (read.after ?? 0)),
      });
    }
    return Promise.resolve({});
  };
}

const NAMES: Record<string, string> = {
  pm: "Portfolio Manager",
  risk: "Risk Officer",
};
const nameOf = (id: string) => NAMES[id] ?? id;

let folders: TeamFolders;
let server: Server;

beforeEach(async () => {
  folders = teamFolders({
    FUND_TEAM_DIR: await mkdtemp(path.join(tmpdir(), "fund-logs-")),
  });
  server = new Server();
});

afterEach(async () => {
  await rm(folders.root, { recursive: true, force: true });
});

function logs(): LogsFolder {
  return new LogsFolder(server, folders, "pm", nameOf, () => {});
}

function fileOf(key: string): Promise<string> {
  return readFile(path.join(folders.logs, "sessions", `${key}.md`), "utf8");
}

function session(id: string, key: string, status: string): TeamSession {
  const teamSession = {
    id,
    key,
    date: key.slice(0, 10),
    status,
    minutes: null,
  };
  server.teamSessions.push(teamSession);
  return teamSession;
}

const said = (agent: string, body: string) => ({
  agent,
  kind: "said",
  toAgents: [],
  toEveryone: true,
  body,
});
const message = (agent: string, to: string, body: string) => ({
  agent,
  kind: "private_message",
  toAgents: [to],
  toEveryone: false,
  body,
});

describe("the message log file of the running team session", () => {
  it("is the file a full read writes, while each write asks only for the entries after those already read", async () => {
    session("today", "2026-12-04", "open");
    server.teamSessionId = "today";
    server.add("today", {
      agent: "server",
      kind: "opened",
      toAgents: [],
      toEveryone: false,
      body: "Work began.",
    });
    const kept = logs();
    await kept.rebuild();
    const added = [
      message("pm", "risk", "Look at AAPL."),
      said("pm", "Let us begin."),
      message("risk", "pm", "Done."),
      said("risk", "I approve."),
      { ...said("pm", "Ended."), kind: "note", toEveryone: false },
    ];
    for (const entry of added) {
      server.add("today", entry);
      await kept.teamSessionChanged();
      expect(await fileOf("2026-12-04")).toBe(
        messageLogFile(server.messageLog("today"), nameOf),
      );
    }
    expect(server.reads).toEqual([
      { teamSessionId: "today" },
      ...added.map((_, index) => ({
        teamSessionId: "today",
        after: index + 1,
      })),
    ]);
  });
});

describe("the message log files at a start", () => {
  it("reads a closed team session again only when its file is not as the runner wrote it", async () => {
    session("earlier", "2026-12-03", "closed");
    server.add("earlier", said("pm", "Yesterday."));
    session("today", "2026-12-04", "open");
    server.teamSessionId = "today";
    const readsOfEarlier = () =>
      server.reads.filter(({ teamSessionId }) => teamSessionId !== "today")
        .length;

    await logs().rebuild();
    expect(readsOfEarlier()).toBe(1);
    await logs().rebuild();
    expect(readsOfEarlier()).toBe(1);

    await rm(path.join(folders.logs, "sessions", "2026-12-03.md"));
    await logs().rebuild();
    expect(readsOfEarlier()).toBe(2);
    expect(await fileOf("2026-12-03")).toBe(
      messageLogFile(server.messageLog("earlier"), nameOf),
    );

    server.teamSessions.splice(0, 1);
    session("other-database", "2026-12-03", "closed");
    server.add("other-database", said("pm", "Another fund's day."));
    await logs().rebuild();
    expect(readsOfEarlier()).toBe(3);
    expect(await fileOf("2026-12-03")).toBe(
      messageLogFile(server.messageLog("other-database"), nameOf),
    );
  });
});

describe("the message log file of a session of the former team", () => {
  it("holds the server's entries and the speech at meetings, and leaves out private messages, notes, reports and hands", () => {
    const entries: Entry[] = [
      ["server", "opened"],
      ["pm", "private_message"],
      ["pm", "note"],
      ["analyst-a", "report"],
      ["pm", "said"],
      ["analyst-a", "hand"],
    ].map(([agent, kind], index) => ({
      position: index + 1,
      agent,
      kind,
      toAgents: [],
      toEveryone: kind === "said",
      body: `entry ${String(index + 1)}`,
    }));
    const file = messageLogFile(
      {
        teamSession: {
          id: "m",
          key: "2026-11-27",
          date: "2026-11-27",
          status: "closed",
          minutes: null,
        },
        entries,
      },
      (id) => id,
    );
    expect(
      entries
        .filter((entry) => file.includes(`\n${entry.body}\n`))
        .map((entry) => entry.kind),
    ).toEqual(["opened", "said"]);
  });
});
