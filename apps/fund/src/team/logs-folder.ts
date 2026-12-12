import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { RunnerToolName } from "#src/fund/runner/runner-tool-inputs.ts";
import { writeAtomically } from "#src/research/research-file.ts";
import {
  EVERYONE,
  onMessageLogFile,
  SERVER_SPEAKER,
} from "./on-message-log-file.ts";
import type { ProcessMetrics } from "./process-metrics-log.ts";
import type { TeamFolders } from "./team-folders.ts";

/** What the logs folder reads the server with: `ServerClient` or a test's stand-in. */
export interface LogsFolderServer {
  teamSessionId: string | undefined;
  must: (
    tool: RunnerToolName,
    input: unknown,
    agentId: string,
  ) => Promise<unknown>;
}

const teamSessionSchema = z.object({
  id: z.string(),
  key: z.string(),
  date: z.string(),
  status: z.string(),
  minutes: z.string().nullable(),
});
const teamSessionsSchema = z.object({
  teamSessions: z.array(teamSessionSchema),
});
const messageLogSchema = z.object({
  teamSession: teamSessionSchema,
  entries: z.array(
    z.object({
      position: z.number(),
      agent: z.string(),
      kind: z.string(),
      toAgents: z.array(z.string()),
      toEveryone: z.boolean(),
      body: z.string(),
    }),
  ),
});
type Entry = z.infer<typeof messageLogSchema>["entries"][number];
export type TeamSessionMessageLog = z.infer<typeof messageLogSchema>;

const metricsSchema = z.object({ processes: z.array(z.unknown()) });

/**
 * The format version of the file that `messageLogFile` writes. A closed
 * session's file is written again only when this number changes, so raise
 * it whenever a change alters what `messageLogFile`, `entryHeading` or
 * `onMessageLogFile` puts in the file.
 */
const MESSAGE_LOG_FILE_FORMAT = 2;

/**
 * A record of the message log file of each closed session that the runner
 * wrote into this team folder, by the session's id: the session's key, the
 * sha256 of the file as written, and the name that its headings gave each
 * agent.
 */
const writtenSchema = z.object({
  format: z.literal(MESSAGE_LOG_FILE_FORMAT),
  teamSessions: z.record(
    z.string(),
    z.object({
      key: z.string(),
      sha256: z.string(),
      names: z.record(z.string(), z.string()),
    }),
  ),
});
type Written = z.infer<typeof writtenSchema>["teamSessions"];

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

const SERVER_ENTRY: Record<string, string> = {
  opened: "Work began",
  resumed: "Resumed",
  interrupted: "Interrupted",
  abandoned: "Abandoned",
  closed: "Ended",
};

/**
 * The heading of an entry: `## 3. Portfolio Manager → everyone` for what
 * was said at the meeting; older message logs also have `## 4. Health Care
 * Analyst (reply to Portfolio Manager)` and `## 5. Portfolio Manager`. The
 * number counts only the entries in the file, so it does not reveal how many
 * entries the file leaves out.
 */
function entryHeading(
  entry: Entry,
  index: number,
  nameOf: (agentId: string) => string,
): string {
  const number = `${String(index + 1)}.`;
  if (entry.agent === SERVER_SPEAKER && entry.kind === "unsolved") {
    return `## ${number} Could not work when work stopped: ${entry.toAgents.map(nameOf).join(", ")}`;
  }
  if (entry.agent === SERVER_SPEAKER) {
    return `## ${number} ${SERVER_ENTRY[entry.kind] ?? entry.kind}`;
  }
  const speaker = nameOf(entry.agent);
  if (entry.toEveryone) return `## ${number} ${speaker} → ${EVERYONE}`;
  if (entry.kind === "reply") {
    return `## ${number} ${speaker} (reply to ${entry.toAgents.map(nameOf).join(", ")})`;
  }
  if (entry.toAgents.length > 0) {
    return `## ${number} ${speaker} → ${entry.toAgents.map(nameOf).join(", ")}`;
  }
  return `## ${number} ${speaker}`;
}

/**
 * The message log of one session as a Markdown file that every agent can
 * read: the minutes, if any, then the server's entries and what was said at
 * its meetings, in order. Private messages, reports, working notes and
 * raised hands stay out.
 */
export function messageLogFile(
  { teamSession, entries }: TeamSessionMessageLog,
  nameOf: (agentId: string) => string,
): string {
  return [
    `# ${teamSession.key} (${teamSession.status})`,
    "",
    ...(teamSession.minutes === null ? [] : [teamSession.minutes, ""]),
    ...entries
      .filter(onMessageLogFile)
      .flatMap((entry, index) => [
        entryHeading(entry, index, nameOf),
        "",
        entry.body,
        "",
      ]),
  ].join("\n");
}

/**
 * The `logs/` folder that the agents read. It holds the server's sessions
 * (`sessions/<key>.md`), the orders, the trade log and the metrics of each
 * session (`metrics/<key>.json`). Only the runner writes it.
 */
export class LogsFolder {
  readonly #server: LogsFolderServer;
  readonly #folders: TeamFolders;
  readonly #agentId: string;
  readonly #nameOf: (agentId: string) => string;
  readonly #log: (line: string) => void;
  /** Chains the writes to `logs/` so that they run one at a time and an older state never overwrites a newer one. */
  #chain: Promise<void> = Promise.resolve();
  /** For each kind of write, the one queued and not started yet. */
  readonly #queued = new Map<string, Promise<void>>();
  /** The entries of this session's file read so far, and the position of the last entry read. */
  #held: { teamSessionId: string; entries: Entry[]; last: number } | undefined;

  /** `agentId` is the agent that the reads are made as; `nameOf` gives the names the agents see. */
  constructor(
    server: LogsFolderServer,
    folders: TeamFolders,
    agentId: string,
    nameOf: (agentId: string) => string,
    log: (line: string) => void,
  ) {
    this.#server = server;
    this.#folders = folders;
    this.#agentId = agentId;
    this.#nameOf = nameOf;
    this.#log = log;
  }

  async #write(relative: string, body: string): Promise<void> {
    await writeAtomically(
      path.join(this.#folders.logs, relative),
      body,
      new Date(),
    );
  }

  async #json(file: string, tool: RunnerToolName, input: unknown) {
    const body = await this.#server.must(tool, input, this.#agentId);
    await this.#write(file, `${JSON.stringify(body, null, 2)}\n`);
  }

  /** The file where the runner records the message log files of closed sessions that it wrote. No agent reads it. */
  get #writtenFile(): string {
    return path.join(this.#folders.agents, "logs-written.json");
  }

  async #readWritten(): Promise<Written> {
    try {
      return writtenSchema.parse(
        JSON.parse(await readFile(this.#writtenFile, "utf8")),
      ).teamSessions;
    } catch {
      return {};
    }
  }

  /** True when the closed session's file on disk is the one the runner wrote, and its headings would still give the same names. */
  async #stillWritten(
    teamSession: { id: string; key: string },
    written: Written,
  ): Promise<boolean> {
    const noted = Object.hasOwn(written, teamSession.id)
      ? written[teamSession.id]
      : undefined;
    if (noted?.key !== teamSession.key) return false;
    for (const [id, name] of Object.entries(noted.names)) {
      if (this.#nameOf(id) !== name) return false;
    }
    try {
      const body = await readFile(
        path.join(this.#folders.logs, "sessions", `${teamSession.key}.md`),
        "utf8",
      );
      return sha256(body) === noted.sha256;
    } catch {
      return false;
    }
  }

  /**
   * Writes a session's file. The running team session's message log is read
   * in full once, and from then on only the entries after the last one read.
   * When the session is closed, the file is recorded in `written`.
   */
  async #writeMessageLogFile(
    teamSessionId: string,
    written?: Written,
  ): Promise<void> {
    const held =
      this.#held?.teamSessionId === teamSessionId ? this.#held : undefined;
    const messageLog = messageLogSchema.parse(
      await this.#server.must(
        "read_message_log",
        held === undefined
          ? { teamSessionId }
          : { teamSessionId, after: held.last },
        this.#agentId,
      ),
    );
    const entries = [
      ...(held?.entries ?? []),
      ...messageLog.entries.filter(onMessageLogFile),
    ];
    if (teamSessionId === this.#server.teamSessionId) {
      this.#held = {
        teamSessionId,
        entries,
        last: messageLog.entries.at(-1)?.position ?? held?.last ?? 0,
      };
    }
    const body = messageLogFile(
      { teamSession: messageLog.teamSession, entries },
      this.#nameOf,
    );
    await this.#write(
      path.join("sessions", `${messageLog.teamSession.key}.md`),
      body,
    );
    if (written === undefined || messageLog.teamSession.status !== "closed")
      return;
    const names: Record<string, string> = {};
    for (const entry of entries) {
      for (const id of [entry.agent, ...entry.toAgents]) {
        names[id] = this.#nameOf(id);
      }
    }
    written[teamSessionId] = {
      key: messageLog.teamSession.key,
      sha256: sha256(body),
      names,
    };
  }

  /**
   * Writes every message log file, the orders and the trade log again from the
   * server. A closed session's message log no longer changes, so it is read
   * again only when its file on disk is not as the runner wrote it. Returns
   * the number of sessions.
   */
  async rebuild(): Promise<number> {
    const { teamSessions } = teamSessionsSchema.parse(
      await this.#server.must("list_team_sessions", {}, this.#agentId),
    );
    const before = await this.#readWritten();
    const written: Written = {};
    for (const teamSession of teamSessions) {
      if (
        teamSession.status === "closed" &&
        teamSession.id !== this.#server.teamSessionId &&
        (await this.#stillWritten(teamSession, before))
      ) {
        written[teamSession.id] = before[teamSession.id];
        continue;
      }
      await this.#writeMessageLogFile(teamSession.id, written);
    }
    await writeAtomically(
      this.#writtenFile,
      `${JSON.stringify({ format: MESSAGE_LOG_FILE_FORMAT, teamSessions: written }, null, 1)}\n`,
      new Date(),
    );
    await this.#json("orders.json", "get_orders", {});
    await this.#json("trade-log.json", "get_trade_log", {});
    return teamSessions.length;
  }

  /**
   * Runs `work` after the writes queued before it. While a write for `key`
   * is queued and has not started, later callers share it: it reads the
   * server when it starts, so it writes the newest state.
   */
  #latest(key: string, work: () => Promise<void>): Promise<void> {
    const queued = this.#queued.get(key);
    if (queued !== undefined) return queued;
    const run = this.#chain.then(() => {
      this.#queued.delete(key);
      return work();
    });
    this.#queued.set(key, run);
    this.#chain = run.catch(() => {});
    return run;
  }

  /** Writes every message log file, the orders and the trade log again after the session ended or stopped. It never throws. */
  teamSessionEnded(): Promise<void> {
    return this.#latest("all", () =>
      this.#keep("the logs", async () => {
        await this.rebuild();
      }),
    );
  }

  async #keep(what: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.#log(
        `   (${what} in logs/ could not be written: ${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }

  /** Writes this session's file again. It never throws. */
  teamSessionChanged(): Promise<void> {
    const teamSessionId = this.#server.teamSessionId;
    if (teamSessionId === undefined) return Promise.resolve();
    return this.#latest("teamSession", () =>
      this.#keep("this session's message log file", () =>
        this.#writeMessageLogFile(teamSessionId),
      ),
    );
  }

  /**
   * Adds the metrics of one runner process to `metrics/<key>.json`, after
   * the metrics of the earlier runner processes of that session. It never
   * throws.
   */
  addProcessMetrics(key: string, run: ProcessMetrics): Promise<void> {
    const file = path.join("metrics", `${key}.json`);
    const append = this.#chain.then(() =>
      this.#keep(file, async () => {
        let processes: unknown[] = [];
        try {
          processes = metricsSchema.parse(
            JSON.parse(
              await readFile(path.join(this.#folders.logs, file), "utf8"),
            ),
          ).processes;
        } catch (error) {
          if (!(
            error instanceof Error &&
            "code" in error &&
            error.code === "ENOENT"
          )) {
            throw error;
          }
        }
        await this.#write(
          file,
          `${JSON.stringify({ teamSession: key, processes: [...processes, run] }, null, 2)}\n`,
        );
      }),
    );
    this.#chain = append;
    return append;
  }

  /** Writes the orders and the trade log again, as the server now gives them. It never throws. */
  async bookChanged(): Promise<void> {
    await this.#latest("orders", () =>
      this.#keep("orders.json", () =>
        this.#json("orders.json", "get_orders", {}),
      ),
    );
    await this.#latest("tradeLog", () =>
      this.#keep("trade-log.json", () =>
        this.#json("trade-log.json", "get_trade_log", {}),
      ),
    );
  }

  /** Writes the orders and this session's file again. It never throws. */
  async ordersChanged(): Promise<void> {
    await this.#latest("orders", () =>
      this.#keep("orders.json", () =>
        this.#json("orders.json", "get_orders", {}),
      ),
    );
    await this.teamSessionChanged();
  }
}
