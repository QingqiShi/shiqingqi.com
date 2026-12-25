import path from "node:path";
import { z } from "zod";
import { privateOwner } from "#src/fund/files/check-file-path.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { isTradingDay } from "#src/fund/market/is-trading-day.ts";
import { type ReportLanguage, sayIn } from "#src/fund/trade-log/say-in.ts";
import {
  finishDay,
  PmUnavailableError,
  pmUnavailableNote,
} from "./finish-day.ts";
import {
  changeLines,
  GOAL,
  leftOpenLines,
  loadOpeningFacts,
  questionsLine,
  scoreboardLines,
  viewsLine,
  SESSION_WORK,
  type OpeningFacts,
} from "./load-opening-facts.ts";
import type { LogsFolder } from "./logs-folder.ts";
import { moveFormerTeamAside } from "./migrate-team-folder.ts";
import type { MessageLogLine } from "./on-message-log-file.ts";
import type { ProcessMetricsLog } from "./process-metrics-log.ts";
import { earlierToday, earlierWork, RESUME_LINE } from "./resume-line.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import { screenParagraphs } from "./screen-paragraphs.ts";
import type { ServerClient } from "./server-client.ts";
import {
  ownPrefix,
  type ReadServerFiles,
  type SyncedFolders,
  type ServerFile,
} from "./synced-folders.ts";
import { makeAgentFolders, type TeamFolders } from "./team-folders.ts";
import type { UsageReport } from "./usage-report.ts";

export { finishDay, PmUnavailableError } from "./finish-day.ts";
export { EARLIER_HEADING, RESUME_LINE } from "./resume-line.ts";

/** What a team session needs from the agents (`Team`). */
export interface AgentRunner {
  /** After the start, reads the team session's message log and which agents have started. */
  open: () => Promise<void>;
  /** True when the agent's first turn of the team session succeeded, in this runner process or an earlier one. */
  started: (agentId: string) => boolean;
  /** The team session's message log, as this runner process knows it. */
  messageLog: () => readonly MessageLogLine[];
  /** Sets the note that opens the agent's first turn in this runner process. */
  noteFor: (agentId: string, first: string) => void;
  /** Runs `hook` before each turn of the agent starts. */
  beforeTurn: (agentId: string, hook: () => Promise<void>) => void;
  /** Starts a turn for the agent, with `message` as its first message. */
  begin: (agentId: string, message?: string) => void;
  /** Gives the agent a message, which starts its next turn. */
  give: (agentId: string, message: string) => void;
  /** Waits until every agent is idle and nothing is pending that would start a turn. */
  settle: () => Promise<void>;
  /** Stops every agent session and waits for the turns to end. */
  stop: (error: Error) => Promise<void>;
  /** Records the end of the team session in the runner events and saves which agents have started. */
  closed: (ended: "closed" | "interrupted") => Promise<void>;
  /** The agents whose turn failed in every attempt and that have not worked since. */
  unsolved: () => readonly { agentId: string; reason: string }[];
  readonly turnsStarted: number;
}

export interface TeamSessionDeps {
  agents: AgentRunner;
  server: ServerClient;
  folders: TeamFolders;
  files: SyncedFolders;
  logs: LogsFolder;
  /** The team. `openTeamSession` loads the names of the agents that left it. */
  roster: Roster;
  usage: UsageReport;
  /** What this runner process did, for `logs/metrics/<key>.json`. */
  metrics: ProcessMetricsLog;
  log: (line: string) => void;
  /** The language of what the runner writes in the message log. */
  language: ReportLanguage;
}

const filesSchema = z.object({
  files: z.array(
    z.union([
      z.object({
        path: z.string(),
        deleted: z.literal(true),
        version: z.number().optional(),
        staleSha256s: z.array(z.string()),
      }),
      z.object({
        path: z.string(),
        sha256: z.string(),
        content: z.string().optional(),
        version: z.number().optional(),
        staleSha256s: z.array(z.string()).optional(),
      }),
    ]),
  ),
});
const openedSchema = z.object({
  teamSession: z.object({ id: z.string(), date: z.string(), key: z.string() }),
  resumed: z.boolean(),
  endedInterrupted: z.string().nullable(),
  restoredFiles: z
    .array(z.object({ path: z.string(), agent: z.string().nullable() }))
    .default([]),
  formerAgents: z.array(z.object({ id: z.string(), name: z.string() })),
  formerTeamCutover: z
    .string()
    .regex(/^[0-9a-z_]+$/)
    .optional(),
});
export type Opened = z.infer<typeof openedSchema>;
const alreadyBeganSchema = z.object({
  alreadyBegan: z.object({ key: z.string(), openedAt: z.string() }),
});

/**
 * Opens a team session. The server resumes the latest team session when it
 * did not close, and otherwise begins a new one, dated today in New York.
 * The scheduled job passes `dailyStartAt`, the instant of its start time
 * today. The server then begins a new team session and ends an interrupted
 * one as it stands. When a team session already began at or after that
 * instant, the server does nothing and this returns null. Sets the team
 * session id on the client, and loads into the roster the names of the
 * agents that left the team.
 */
export async function openTeamSession(
  deps: Pick<TeamSessionDeps, "server" | "roster" | "log"> &
    Partial<Pick<TeamSessionDeps, "metrics">>,
  dailyStartAt?: Date,
): Promise<Opened | null> {
  const { server, roster, metrics, log } = deps;
  const pm = roster.pm();
  // The server keeps each agent's name to show it on the site, so it gets
  // the display name, not the name the agents see.
  const body = await server.must(
    "open_team_session",
    {
      roster: roster.forOpen(),
      ...(dailyStartAt === undefined
        ? {}
        : { dailyStartAt: dailyStartAt.toISOString() }),
    },
    pm.id,
  );
  const already = alreadyBeganSchema.safeParse(body);
  if (already.success) {
    log(
      `Not a start of the scheduled job: the session ${already.data.alreadyBegan.key} began at ${new Date(already.data.alreadyBegan.openedAt).toLocaleString()}, after the job's time today. The team did not work.`,
    );
    return null;
  }
  const result = openedSchema.parse(body);
  server.teamSessionId = result.teamSession.id;
  if (metrics !== undefined) metrics.key = result.teamSession.key;
  roster.load(result.formerAgents);
  if (result.endedInterrupted !== null) {
    log(`Ended the session ${result.endedInterrupted}, which was interrupted.`);
  }
  log(
    `${result.resumed ? "Resumed" : "Began"} the session ${result.teamSession.key} (${result.teamSession.id}).`,
  );
  return result;
}

/** Reads the server's files for `SyncedFolders.open`, as the agent `agentId`. */
export function readServerFiles(
  server: ServerClient,
  agentId: string,
): ReadServerFiles {
  return async (held, owners) =>
    filesSchema.parse(
      await server.must("read_all_files", { held, owners }, agentId),
    ).files;
}

/**
 * Prepares the folders for the agents after `openTeamSession`. First moves
 * the former team's copies aside, once for each cutover that the server
 * names (`moveFormerTeamAside`). A server that names no cutover, or an
 * earlier one, may still send those files, so the move waits for a start on
 * a server that has archived them. Creates the folders of each agent on the team. Writes the server's files into `files/`
 * and into each agent's own folder, when a file is missing there or the user
 * set it back to an earlier version, and removes a copy of a file that the
 * user deleted (`SyncedFolders.open`). Starts the sync
 * of versions from the server's files, and rewrites `logs/`. Returns the
 * server's files.
 */
export async function prepareFolders(
  deps: Pick<
    TeamSessionDeps,
    "server" | "folders" | "files" | "logs" | "roster" | "log"
  >,
  opened: Pick<Opened, "formerTeamCutover">,
): Promise<ServerFile[]> {
  const { server, folders, files, logs, roster, log } = deps;
  const pm = roster.pm();
  const cutover = opened.formerTeamCutover;
  if (cutover !== undefined && moveFormerTeamAside(folders, cutover)) {
    log(
      `Moved the former team's copies to ${path.join(folders.formerTeam, cutover)}.`,
    );
  }
  for (const agent of roster.agents) {
    makeAgentFolders(folders, agent.id);
    files.join(agent);
  }
  const restored = await files.open(readServerFiles(server, pm.id));
  const serverFiles = restored.files;
  const teamSessions = await logs.rebuild();
  const sent = serverFiles.filter(({ content }) => content !== undefined);
  log(
    `${String(serverFiles.length)} file(s) on the server, ${String(sent.length)} sent with their content; written back: ${String(restored.team)} to files/, ${String(restored.own)} to the agents' own folders; removed as the investor deleted them: ${String(restored.removed)}; logs/: ${String(teamSessions)} session(s).`,
  );
  return serverFiles;
}

function json(value: unknown): string {
  return JSON.stringify(value, null, 1);
}

const NEW_YORK = "America/New_York";

function newYorkDate(at: Date): string {
  return exchangeDate(at, NEW_YORK);
}

/** `Wednesday, 25 November 2026`. */
export function longDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

/** `08:15`, the time in New York. */
function newYorkTime(at: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: NEW_YORK,
  }).format(at);
}

/**
 * The first line of an agent's first message: the date and time in New
 * York, and whether today is a trading day. When it is not, the line gives
 * the next trading day.
 */
export function dateTimeLine(at: Date): string {
  const date = newYorkDate(at);
  const when = `${longDate(date)}, ${newYorkTime(at)} New York time.`;
  return isTradingDay(date)
    ? `${when} Today is a trading day.`
    : `${when} The market is closed today. The next trading day is ${longDate(addTradingDays(date, 1))}.`;
}

/** Joins the parts that are not undefined, with a blank line between them. */
function paragraphs(...parts: (string | undefined)[]): string {
  return parts.filter((part) => part !== undefined).join("\n\n");
}

/**
 * The line that tells an agent a file was set back to an earlier version on
 * the site. For a file in the team's folder, the line gives its path there.
 * For a file in the agent's own folder, it gives the path inside that
 * folder.
 */
export function setBackLine(path: string): string {
  const own = privateOwner(path);
  return own === undefined
    ? `${path} has been set back to an earlier version.`
    : `${path.slice(ownPrefix(own).length)} in your private folder has been set back to an earlier version.`;
}

/** The set-back files the agent is told about: every set-back file in the team's folder, and those in its own folder. */
function setBackLines(opened: Opened, agent: TeamAgent): string[] {
  return opened.restoredFiles
    .filter(({ path }) => {
      const owner = privateOwner(path);
      return owner === undefined || owner === agent.id;
    })
    .map(({ path }) => setBackLine(path));
}

/** `Thursday, 10 December 2026, 08:15 New York time`. */
function longInstant(at: Date): string {
  return `${longDate(newYorkDate(at))}, ${newYorkTime(at)} New York time`;
}

/**
 * The PM's first message in a runner process: the date and time, the
 * fund's goal, the scoreboard, the views held, what changed since the
 * previous session began, the open questions, the fund's screen, the holdings with no case and
 * the cases with no conclusion, the session's work, and the set-back files. It gives no shares, values or
 * weights of the fund in any stock.
 */
export function openingMessage(
  facts: OpeningFacts,
  screen: readonly string[],
  at: Date,
  setBack: readonly string[] = [],
): string {
  const changes = changeLines(facts);
  const bullets = (lines: readonly string[]) =>
    lines.map((line) => `- ${line}`).join("\n");
  return [
    dateTimeLine(at),
    GOAL,
    `The scoreboard (get_scoreboard):\n${bullets(scoreboardLines(facts.scoreboard))}`,
    viewsLine(facts),
    facts.previousSessionBegan === null
      ? changes.length === 0
        ? "This is the team's first session."
        : `This is the team's first session. What needs you:\n${bullets(changes)}`
      : `What changed since the previous session began (${longInstant(new Date(facts.previousSessionBegan))}):\n${changes.length === 0 ? "- Nothing that needs you." : bullets(changes)}`,
    questionsLine(facts),
    ...screen,
    ...leftOpenLines(facts),
    SESSION_WORK,
    ...setBack,
  ].join("\n\n");
}

/**
 * Runs one team session in one runner process. First it opens the team
 * session: the server resumes the latest one when it did not close, and
 * otherwise begins a new one.
 *
 * The portfolio manager's first message is `openingMessage`, also when the
 * team session is resumed. After that the runner only reacts: it gives the
 * portfolio manager the end-of-session checks that fail, until the session
 * ends (`finishDay`). When the team session ends, or the runner interrupts
 * it because the runner failed, the runner adds the metrics of this runner
 * process.
 *
 * In a resumed team session, the portfolio manager is told what it wrote
 * earlier and what the book shows it did, so that it repeats no work. A
 * session of the former team never resumes (`openTeamSession`).
 */
export async function runTeamSession(
  deps: TeamSessionDeps,
  {
    dailyStartAt,
    opened: openedBefore,
  }: {
    dailyStartAt?: Date;
    /** The start, when the caller made it. */
    opened?: Opened;
  } = {},
): Promise<void> {
  const { agents, roster, metrics, server, log } = deps;
  const pm = roster.pm();
  const atOpen = openedBefore ?? (await openTeamSession(deps, dailyStartAt));
  if (atOpen === null) return;
  const { key } = atOpen.teamSession;
  try {
    await prepareFolders(deps, atOpen);
    // The portfolio manager hears only about set-back files that are now in a folder.
    const opened = {
      ...atOpen,
      restoredFiles: atOpen.restoredFiles.filter(({ path }) =>
        deps.files.holds(path),
      ),
    };
    await agents.open();
    const [facts, screen] = await Promise.all([
      loadOpeningFacts(server, pm.id),
      server.must("get_screen", {}, pm.id),
    ]);
    const at = server.now();
    agents.noteFor(
      pm.id,
      paragraphs(
        openingMessage(
          facts,
          await screenParagraphs(screen, {
            dir: deps.folders.research,
            ranAt: at,
          }),
          at,
          setBackLines(opened, pm),
        ),
        ...(agents.started(pm.id)
          ? [RESUME_LINE, earlierToday(agents.messageLog(), pm)]
          : []),
        opened.resumed
          ? await earlierWork(server, opened.teamSession.id, pm)
          : undefined,
      ),
    );
    agents.begin(pm.id);

    const closed = await finishDay(deps);
    await agents.closed("closed");
    const run = metrics.finish("closed");
    if (run) await deps.logs.addProcessMetrics(key, run);
    await deps.logs.teamSessionEnded();
    log(
      `Ended. Open orders: ${String(closed.live.length)}, cancelled: ${String(closed.cancelled.length)}.`,
    );
    for (const order of closed.live) log(`  open: ${json(order)}`);
  } catch (error) {
    deps.server.stopWaiting();
    const unsolved = agents.unsolved();
    await agents.stop(
      error instanceof Error ? error : new Error(String(error)),
    );
    await agents.closed("interrupted");
    await interruptTeamSession(deps, pm.id, error, unsolved);
    throw error;
  }
}

/**
 * Marks the team session as interrupted. Sends a note that says why, and the
 * agents that could not work (`unsolved`). When `metrics` is given, adds the
 * metrics of this runner process. Rewrites the logs as far as the server
 * answers.
 */
export async function interruptTeamSession(
  deps: Pick<TeamSessionDeps, "server" | "logs" | "log" | "language"> &
    Partial<Pick<TeamSessionDeps, "metrics">>,
  pmId: string,
  error: unknown,
  unsolved: readonly { agentId: string; reason: string }[] = [],
): Promise<void> {
  const { server, logs, metrics, log, language } = deps;
  if (server.teamSessionId === undefined) return;
  // Stop waiting for the server: a wait still pending would keep the runner process from exiting.
  server.stopWaiting();
  const name = error instanceof Error ? error.name : "Error";
  try {
    const interrupted = await server.call(
      "interrupt_team_session",
      {
        note:
          error instanceof PmUnavailableError
            ? pmUnavailableNote(error.reason, language)
            : sayIn(language)(
                `This session's work was interrupted (${name}).`,
                `这段工作被打断了（${name}）。`,
              ),
        unsolved,
      },
      pmId,
    );
    if (interrupted.ok) {
      log("Interrupted the session. A start by hand resumes it.");
    }
  } catch {
    // The server may be what failed; the session then stays open and a
    // later runner process resumes it the same way.
  }
  const run = metrics?.finish("interrupted");
  if (metrics?.key !== undefined && run) {
    await logs.addProcessMetrics(metrics.key, run);
  }
  await logs.teamSessionEnded();
}
