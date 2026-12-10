import { z } from "zod";
import {
  PLAYBOOK_PATH,
  privateOwner,
} from "#src/fund/files/check-file-path.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { isTradingDay } from "#src/fund/market/is-trading-day.ts";
import { type ReportLanguage, sayIn } from "#src/fund/trade-log/say-in.ts";
import {
  finishDay,
  PmUnavailableError,
  pmUnavailableNote,
} from "./finish-day.ts";
import { interruptedMeeting } from "./interrupted-meeting.ts";
import { loadIndex, type SessionIndex } from "./load-index.ts";
import type { LogsFolder } from "./logs-folder.ts";
import type { ProcessMetricsLog } from "./process-metrics-log.ts";
import {
  earlierToday,
  resumeLine,
  agentResumeLine,
  earlierWork,
} from "./resume-line.ts";
import type { Roster, TeamAgent } from "./roster.ts";
import { runnerEventLines } from "./runner-events.ts";
import type { ServerClient } from "./server-client.ts";
import {
  ownPrefix,
  type SyncedFolders,
  type ServerFile,
} from "./synced-folders.ts";
import { makeAgentFolders, type TeamFolders } from "./team-folders.ts";
import type { MessageLogLine } from "./undelivered.ts";
import type { UsageReport } from "./usage-report.ts";

export {
  signOffRequest,
  signOffResult,
  unsignedLine,
} from "./sign-off-request.ts";
export { finishDay, PmUnavailableError, wrapUpLine } from "./finish-day.ts";
export {
  EARLIER_HEADING,
  RESUME_LINE,
  resumeLine,
  agentResumeLine,
} from "./resume-line.ts";

/** What a session needs of the agents (`Team`). */
export interface AgentRunner {
  /** Reads the session's message log and what was delivered to each agent, after the start. */
  open: () => Promise<void>;
  /** True when the agent's first turn of the session ended well, in this runner process or an earlier one. */
  started: (agentId: string) => boolean;
  /** The session's message log, as this runner process knows it. */
  messageLog: () => readonly MessageLogLine[];
  /** The message log positions delivered to the agent in the session, in this runner process or an earlier one. */
  deliveredBefore: (agentId: string) => ReadonlySet<number>;
  /** Leaves an agent the note that comes first in its first turn of the runner process. */
  noteFor: (agentId: string, first: string) => void;
  /** Runs `hook` before each turn of the agent starts. */
  beforeTurn: (agentId: string, hook: () => Promise<void>) => void;
  /** Starts the agent's turn, with `message` as its line. */
  begin: (agentId: string, message?: string) => void;
  /** What the runner does for an analyst hired during the session. */
  onHire: (hired: (agent: TeamAgent) => void) => void;
  /** A line of the session that starts the agent's next turn. */
  give: (agentId: string, message: string) => void;
  /** Waits until every agent is idle and nothing waits that starts a turn. */
  settle: () => Promise<void>;
  /** Stops every agent session and waits for the turns to end. */
  stop: (error: Error) => Promise<void>;
  /** Marks the end of the session in the runner events and saves what was delivered to each agent. */
  closed: (ended: "closed" | "interrupted") => Promise<void>;
  /** The agents whose turn failed in every attempt and that have not worked since. */
  unsolved: () => readonly { agentId: string; reason: string }[];
  readonly turnsStarted: number;
  readonly hearingTurns: number;
}

export interface TeamSessionDeps {
  agents: AgentRunner;
  server: ServerClient;
  folders: TeamFolders;
  files: SyncedFolders;
  logs: LogsFolder;
  /** The team: the open loads it, and a hire or a dismissal changes it. */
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
    z.object({
      path: z.string(),
      sha256: z.string(),
      content: z.string().optional(),
      version: z.number().optional(),
      staleSha256s: z.array(z.string()).optional(),
    }),
  ),
});
const openedSchema = z.object({
  teamSession: z.object({ id: z.string(), date: z.string(), key: z.string() }),
  resumed: z.boolean(),
  endedInterrupted: z.string().nullable(),
  restoredFiles: z
    .array(z.object({ path: z.string(), agent: z.string().nullable() }))
    .default([]),
  team: z.array(
    z.object({
      id: z.string(),
      role: z.string(),
      name: z.string(),
      brief: z.string(),
    }),
  ),
  formerAnalysts: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type Opened = z.infer<typeof openedSchema>;
const alreadyBeganSchema = z.object({
  alreadyBegan: z.object({ key: z.string(), openedAt: z.string() }),
});

/**
 * Starts the team's work: the server resumes the latest session when it
 * did not close, else begins a new one, dated today in New York. A start
 * of the scheduled job gives `dailyStartAt`, the instant of its time
 * today: the server then begins a new session, ending an interrupted one
 * as it stands, or does nothing when a session began at or after that
 * instant, and then this gives null. Sets the session on the client, and
 * loads the team that the server gives back into the roster.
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
  roster.load(result.team, result.formerAnalysts);
  if (result.endedInterrupted !== null) {
    log(`Ended the session ${result.endedInterrupted}, which was interrupted.`);
  }
  log(
    `${result.resumed ? "Resumed" : "Began"} the session ${result.teamSession.key} (${result.teamSession.id}).`,
  );
  return result;
}

/**
 * Makes the folders ready for the agents after the open: makes the folders
 * of each agent on the team, writes into `files/` and into each agent's own
 * folder each of the server's files that is not there, and each that the
 * user set back (`SyncedFolders.open`); starts the sync of versions from
 * the server's files, and writes `logs/` again. Gives the server's files.
 */
export async function prepareFolders(
  deps: Pick<
    TeamSessionDeps,
    "server" | "folders" | "files" | "logs" | "roster" | "log"
  >,
): Promise<ServerFile[]> {
  const { server, folders, files, logs, roster, log } = deps;
  const pm = roster.pm();
  for (const agent of roster.agents) {
    makeAgentFolders(folders, agent.id);
    files.join(agent);
  }
  const restored = await files.open(async (held) => {
    // The playbook's text decides the playbook line, so it always comes.
    const others = Object.fromEntries(
      Object.entries(held).filter(([path]) => path !== PLAYBOOK_PATH),
    );
    return filesSchema.parse(
      await server.must("read_all_files", { held: others }, pm.id),
    ).files;
  });
  const serverFiles = restored.files;
  const teamSessions = await logs.rebuild();
  const sent = serverFiles.filter(({ content }) => content !== undefined);
  log(
    `${String(serverFiles.length)} file(s) on the server, ${String(sent.length)} sent with their content; written back: ${String(restored.team)} to files/, ${String(restored.own)} to the agents' own folders; logs/: ${String(teamSessions)} session(s).`,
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
 * York, and whether the market trades that day, or when it trades next.
 */
export function dateTimeLine(at: Date): string {
  const date = newYorkDate(at);
  const when = `${longDate(date)}, ${newYorkTime(at)} New York time.`;
  return isTradingDay(date)
    ? `${when} Today is a trading day.`
    : `${when} The market is closed today. The next trading day is ${longDate(addTradingDays(date, 1))}.`;
}

/** What every agent is told of the playbook in its first message of a runner process; `files` is the team's folder. */
export function playbookLine(files: string): string {
  return `The fund's playbook is at ${files}/playbook.md. Read it before you start.`;
}

/** The parts that are given, one blank line apart. */
function paragraphs(...parts: (string | undefined)[]): string {
  return parts.filter((part) => part !== undefined).join("\n\n");
}

/**
 * What an agent is told of a file that was set back to an earlier version
 * on the site: for a file of the team's folder its path there, for a file
 * of the agent's own folder its path in that folder.
 */
export function setBackLine(path: string): string {
  const own = privateOwner(path);
  return own === undefined
    ? `${path} has been set back to an earlier version.`
    : `${path.slice(ownPrefix(own).length)} in your private folder has been set back to an earlier version.`;
}

/**
 * The files set back that an agent is told of: its own, and those of the
 * team's folder whose version it wrote; the PM, all of the team's folder.
 */
function setBackLines(opened: Opened, agent: TeamAgent): string[] {
  return opened.restoredFiles
    .filter(({ path, agent: writer }) =>
      privateOwner(path) === undefined
        ? agent.role === "pm" || writer === agent.id
        : privateOwner(path) === agent.id,
    )
    .map(({ path }) => setBackLine(path));
}

/** The note of an agent other than the PM for its first turn of a runner process: the date and time, the playbook line when the fund has a playbook, and its files that were set back. */
function agentNote(
  opened: Opened,
  playbook: string | undefined,
  agent: TeamAgent,
  at: Date,
): string {
  return [
    dateTimeLine(at),
    ...(playbook === undefined ? [] : [playbook]),
    ...setBackLines(opened, agent),
  ].join("\n\n");
}

function usd(amount: number): string {
  return amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** The index lines, each with the tool that has the detail; a count of zero has no line. */
export function indexLines(index: SessionIndex): string[] {
  const counted = (n: number, line: string) => (n > 0 ? [line] : []);
  return [
    index.navAsOfClose !== null
      ? `Net asset value: USD ${usd(index.nav)}, at the close of ${longDate(index.navAsOfClose)} (get_status).`
      : index.holdings === 0
        ? `Net asset value: USD ${usd(index.nav)}, all in cash (get_status).`
        : `Net asset value: USD ${usd(index.nav)}, with the holdings at cost: no close of them is stored (get_status).`,
    ...counted(
      index.holdings,
      `Holdings: ${String(index.holdings)} (get_status).`,
    ),
    ...counted(
      index.openOrders,
      `Open orders: ${String(index.openOrders)} (get_orders).`,
    ),
    ...counted(
      index.waitingOrders,
      `Orders waiting for the risk officer's sign-off: ${String(index.waitingOrders)} (get_orders).`,
    ),
    ...counted(
      index.dueReminders,
      `Reminders due: ${String(index.dueReminders)} (get_reminders).`,
    ),
    ...counted(
      index.unconfirmedSplits,
      `Splits not yet applied to the holdings: ${String(index.unconfirmedSplits)} (get_status).`,
    ),
    ...counted(
      index.deskNotes,
      `Notes from the trading desk: ${String(index.deskNotes)} (get_orders).`,
    ),
    ...counted(
      index.investorNotes,
      `Notes from the investor: ${String(index.investorNotes)} (get_investor_notes).`,
    ),
  ];
}

/**
 * The portfolio manager's first message of a runner process: the date and
 * time, the playbook line when the fund has a playbook, the index of where
 * the fund stands, in counts only, and the files set back.
 */
export function openingMessage(
  index: SessionIndex,
  playbook: string | undefined,
  setBack: readonly string[] = [],
): string {
  return [
    dateTimeLine(index.at),
    playbook,
    `Where things stand:\n${indexLines(index)
      .map((line) => `- ${line}`)
      .join("\n")}`,
    ...setBack,
  ]
    .filter((part) => part !== undefined)
    .join("\n\n");
}

/**
 * Runs one session in one runner process. First the start, which resumes
 * the latest session when it did not close and else begins a new one, and
 * gives the team. Only the portfolio manager starts: its first message is
 * the date and time, the playbook line and the index of where the fund
 * stands, also when the session is resumed. Every other agent, an analyst
 * hired during the session too, starts when something arrives for it, and
 * its first message of the runner process gives the date and time and the
 * playbook line before what arrived. After that the program only reacts: a
 * private message or speech starts the turn of an idle colleague, an order
 * goes to the risk officer and the decision to the portfolio manager,
 * until no one has work left (`finishDay`). At the end, and when it
 * interrupts the session on a failure of the program, it adds the metrics
 * of this runner process. A resumed session delivers to each agent what
 * was not delivered to it, tells it what it wrote before, and repeats no
 * work.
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
  const { agents, folders, roster, metrics, server, log } = deps;
  const pm = roster.pm();
  const atOpen = openedBefore ?? (await openTeamSession(deps, dailyStartAt));
  if (atOpen === null) return;
  const { key } = atOpen.teamSession;
  try {
    const playbookText = (await prepareFolders(deps)).find(
      (file) => file.path === PLAYBOOK_PATH,
    )?.content;
    // An agent is told only of a file that its folder now has as set back.
    const opened = {
      ...atOpen,
      restoredFiles: atOpen.restoredFiles.filter(({ path }) =>
        deps.files.holds(path),
      ),
    };
    const playbook =
      playbookText === undefined || playbookText.trim() === ""
        ? undefined
        : playbookLine(folders.files);
    // Read before `agents.open()`, which starts this runner process's part of the runner events.
    const interrupted = interruptedMeeting(
      runnerEventLines(folders, key),
      opened.teamSession.id,
    );
    await agents.open();
    const workOf = (agent: TeamAgent) =>
      opened.resumed
        ? earlierWork(server, opened.teamSession.id, agent, roster)
        : Promise.resolve(undefined);
    const noteOnFirstTurn = (agent: TeamAgent) => {
      let noted = false;
      agents.beforeTurn(agent.id, async () => {
        if (noted) return;
        const work = await workOf(agent);
        agents.noteFor(
          agent.id,
          paragraphs(
            agentNote(opened, playbook, agent, server.now()),
            ...(agents.started(agent.id)
              ? [
                  agentResumeLine(interrupted),
                  earlierToday(
                    agents.messageLog(),
                    agent,
                    roster,
                    agents.deliveredBefore(agent.id),
                  ),
                ]
              : []),
            work,
          ),
        );
        noted = true;
      });
    };
    agents.onHire(noteOnFirstTurn);
    for (const agent of roster.agents) {
      if (agent.id !== pm.id) noteOnFirstTurn(agent);
    }
    agents.noteFor(
      pm.id,
      paragraphs(
        openingMessage(
          await loadIndex(server, pm.id),
          playbook,
          setBackLines(opened, pm),
        ),
        ...(agents.started(pm.id)
          ? [
              resumeLine(interrupted, roster),
              earlierToday(
                agents.messageLog(),
                pm,
                roster,
                agents.deliveredBefore(pm.id),
              ),
            ]
          : []),
        await workOf(pm),
      ),
    );
    agents.begin(pm.id);

    const closed = await finishDay(deps, key);
    await agents.closed("closed");
    const run = metrics.finish("closed");
    if (run) await deps.logs.addProcessMetrics(key, run);
    await deps.logs.teamSessionEnded();
    log(
      `Ended. Open orders: ${String(closed.live.length)}, waiting for a sign-off: ${String(closed.waiting.length)}, vetoed: ${String(closed.vetoed.length)}, cancelled: ${String(closed.cancelled.length)}.`,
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
 * Marks the session as interrupted, with a note that says why and the
 * agents that could not work (`unsolved`, as a close gives them), adds the
 * metrics of the runner process when `metrics` is given, and writes the
 * logs again, as far as the server answers.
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
  // The runner process ends: a wait for the server would keep it from ending.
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
