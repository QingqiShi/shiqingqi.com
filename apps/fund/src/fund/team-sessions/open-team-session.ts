import { runTransaction } from "@tuja/server-db/run-transaction";
import { desc, eq, gte, lt, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { loadTeam, type TeamAgentInfo } from "../agents/load-team.ts";
import { upsertRoster, type RosterAgent } from "../agents/upsert-roster.ts";
import {
  tellUserRestores,
  type RestoredFile,
} from "../files/tell-user-restores.ts";
import { FORMER_TEAM_CUTOVER } from "../former-team-mark.ts";
import { teamSessions } from "../fund-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { upsertInstruments } from "../market/upsert-instruments.ts";
import {
  appendToMessageLog,
  SERVER_SPEAKER,
} from "../message-log/append-to-message-log.ts";
import { runnerRequests } from "../runner/runner-requests-schema.ts";
import type { ReportLanguage } from "../trade-log/say-in.ts";
import { tradeLogText } from "../trade-log/trade-log-text.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { TeamSession } from "../types.ts";
import { loadSessionKey } from "./session-keys.ts";

/** How long the server keeps its answers to runner calls, so that a resent call gets its answer again. */
const KEEP_ANSWERS_MS = 2 * 24 * 60 * 60 * 1000;

export interface OpenedTeamSession {
  teamSession: Pick<TeamSession, "id" | "date" | "status" | "openedAt"> & {
    /** The session's name in the runner's files (`sessionKeys`). */
    key: string;
  };
  /** True when the latest session had not closed, and this start resumes it. */
  resumed: boolean;
  /** The name in the runner's files of the interrupted session that this start of the scheduled job ended; null when it ended none. */
  endedInterrupted: string | null;
  /** The files that the user set back to an earlier version since the team was last told. */
  restoredFiles: RestoredFile[];
  /** The team now: the agents in the runner's roster. */
  team: TeamAgentInfo[];
  /** The agents that left the team, by id and name. */
  formerAgents: { id: string; name: string }[];
  /** The migration that last marked everything as the former team's. The runner moves its local copies aside once for each. */
  formerTeamCutover: string;
}

/** The result when the scheduled job starts after a session already began at or after the job's time today. The start does nothing else. */
export interface AlreadyBegan {
  alreadyBegan: { key: string; openedAt: Date };
}

interface OpenOptions {
  roster: readonly RosterAgent[];
  language?: ReportLanguage;
  /** Only the scheduled job gives this: its start time today. */
  dailyStartAt?: Date;
  now?: Date;
}

/** Keeps two starts from both beginning a session. */
async function lockStarts(tx: FundDb): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(7366, 3)`);
}

/**
 * Starts the team's work. When the latest session did not close (it was
 * interrupted, or its runner process stopped without saying so), this
 * resumes it, unless it is the former team's. Otherwise it begins a new session, dated the New York date of
 * `now`. A date can have any number of sessions, and only one runs at a time.
 * It upserts the roster and the instruments, and deletes the kept answers to
 * runner calls that are older than two days. It does nothing else: it books
 * no cash (the user puts in the starting deposit as a row before the first
 * session), fetches no prices, and writes nothing about orders (an order
 * with no recorded fill did not fill, and an order past its last day reads
 * as expired). A reminder is due from its date.
 *
 * The scheduled job passes `dailyStartAt`, its start time today. When a
 * session began at or after that time, the start does nothing
 * (`AlreadyBegan`). Otherwise it always begins a new session, and when the
 * latest session did not close, that session ends as it stands, with a note
 * in its message log. A session of the former team that did not close ends
 * in the same way at any start.
 */
export async function openTeamSession(
  db: FundDb,
  options: OpenOptions & { dailyStartAt?: undefined },
): Promise<OpenedTeamSession>;
export async function openTeamSession(
  db: FundDb,
  options: OpenOptions,
): Promise<OpenedTeamSession | AlreadyBegan>;
export async function openTeamSession(
  db: FundDb,
  { roster, language = "zh", dailyStartAt, now = new Date() }: OpenOptions,
): Promise<OpenedTeamSession | AlreadyBegan> {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const { say } = tradeLogText(language);
  await upsertRoster(db, roster, now);
  await upsertInstruments(db);
  await db
    .delete(runnerRequests)
    .where(
      lt(runnerRequests.claimedAt, new Date(now.getTime() - KEEP_ANSWERS_MS)),
    );

  return runTransaction(db, async (tx) => {
    await lockStarts(tx);
    if (dailyStartAt !== undefined) {
      const began = (
        await tx
          .select()
          .from(teamSessions)
          .where(gte(teamSessions.openedAt, dailyStartAt))
          .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
          .limit(1)
      ).at(0);
      if (began !== undefined) {
        return {
          alreadyBegan: {
            key: await loadSessionKey(tx, began),
            openedAt: began.openedAt,
          },
        };
      }
    }
    const latest = (
      await tx
        .select()
        .from(teamSessions)
        .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
        .limit(1)
        .for("update")
    ).at(0);
    const notClosed = latest !== undefined && latest.status !== "closed";
    const resume = notClosed && dailyStartAt === undefined && !latest.archived;
    let endedInterrupted: string | null = null;
    if (notClosed && !resume) {
      await tx
        .update(teamSessions)
        .set({ status: "closed", closedAt: now, updatedAt: now })
        .where(eq(teamSessions.id, latest.id));
      await appendToMessageLog(tx, latest.id, {
        agent: SERVER_SPEAKER,
        kind: "closed",
        body: say(
          "This session ended here, interrupted: the next session began.",
          "本次工作在中断处结束：下一次工作已经开始。",
        ),
      });
      endedInterrupted = await loadSessionKey(tx, latest);
    }
    const teamSession = resume
      ? (
          await tx
            .update(teamSessions)
            .set({ status: "open", updatedAt: now })
            .where(eq(teamSessions.id, latest.id))
            .returning()
        )[0]
      : (
          await tx
            .insert(teamSessions)
            .values({
              date: today,
              status: "open",
              openedAt: now,
              updatedAt: now,
            })
            .returning()
        )[0];

    await appendToMessageLog(tx, teamSession.id, {
      agent: SERVER_SPEAKER,
      kind: resume ? "resumed" : "opened",
      body: resume
        ? say("Work resumed.", "工作继续。")
        : say("Work began.", "工作开始。"),
    });

    return {
      teamSession: {
        id: teamSession.id,
        date: teamSession.date,
        status: teamSession.status,
        openedAt: teamSession.openedAt,
        key: await loadSessionKey(tx, teamSession),
      },
      resumed: resume,
      endedInterrupted,
      restoredFiles: await tellUserRestores(tx, teamSession.id),
      ...(await loadTeam(tx)),
      formerTeamCutover: FORMER_TEAM_CUTOVER,
    };
  });
}
