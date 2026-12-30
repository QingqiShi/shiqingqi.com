import { desc, sql } from "drizzle-orm";
import "server-only";
import type { FundDb } from "#src/db/types.ts";
import {
  cashViews,
  investmentCases,
  investmentViews,
  researchQuestions,
} from "../decisions/decisions-schema.ts";
import { teamSessions } from "../fund-schema.ts";
import { countExpenses } from "../team-expenses/count-expenses.ts";
import { shownPlannedStarts } from "../team-start/plan-start.ts";
import {
  latestStartRequest,
  startRequestPhase,
  type StartRequestRow,
} from "../team-start/request-start.ts";
import { startReports } from "../team-start/start-reports-schema.ts";
import { loadOrdersStamp } from "./load-live-message-log.ts";

/** How many rows `table` has and how many of them are scored, as `rows:scored`. A score is set once, so the pair changes with every new row and every score. */
function recordCount(
  table: typeof investmentViews | typeof investmentCases | typeof cashViews,
) {
  return sql<string>`(select count(*) || ':' || count(${table.outcome}) from ${table})`;
}

/** `recordCount` of the views, the cases and the cash views, the number of questions, open and closed, with the time of the latest findings, and a hash of the titles of the views, the only words of these records on the page of a session, which the session can change. */
async function recordCounts(db: FundDb): Promise<string> {
  const [row] = await db
    .select({
      views: recordCount(investmentViews),
      cases: recordCount(investmentCases),
      titles: sql<string>`(select coalesce(md5(string_agg(${investmentViews.title}, '|' order by ${investmentViews.id})), '') from ${investmentViews})`,
      cash: recordCount(cashViews),
      questions: sql<string>`(select count(*) || ':' || count(${researchQuestions.closedAt}) || ':' || coalesce(max(${researchQuestions.findingsAt})::text, '') from ${researchQuestions})`,
    })
    .from(sql`(select 1) as one`);
  return `${row.views}|${row.cases}|${row.titles}|${row.cash}|${row.questions}`;
}

/** The pages that `DeskWatcher` reloads. */
export const DESK_PAGES = ["fund", "manager", "session"] as const;
export type DeskPage = (typeof DESK_PAGES)[number];

/**
 * A string that changes when `page` has something new to show. On every
 * page, a team session begins, resumes or ends. Besides, on `fund` and
 * `manager`, a runner start fails; on `fund` and `session`, one of the
 * latest team session's orders changes (while a session runs, `manager` has
 * `useLiveSession`, which watches them); on `fund`, the runner books the
 * team's expenses; on `manager`, the state of the user's latest start
 * request changes, also when the request only expires, and a planned session is
 * added or cancelled or changes its state; and on `session`, a
 * view, a case or a cash view is written or scored, a view gets another
 * title, or a question is opened, gets findings or is closed. On `fund` and `session`, the summary of the
 * latest session changes. A page that reads the latest start request itself passes that
 * read as `startRequest`.
 */
export async function loadDeskStamp(
  db: FundDb,
  page: DeskPage,
  startRequest?: Promise<StartRequestRow | null>,
): Promise<string> {
  const [latest, report, request, planned, expenses, records] =
    await Promise.all([
      db
        .select({
          id: teamSessions.id,
          status: teamSessions.status,
          summary: sql<string>`md5(coalesce(${teamSessions.minutes}, ''))`,
        })
        .from(teamSessions)
        .orderBy(desc(teamSessions.openedAt), desc(teamSessions.id))
        .limit(1)
        .then((rows) => rows.at(0)),
      page === "session"
        ? undefined
        : db
            .select({ id: startReports.id })
            .from(startReports)
            .orderBy(desc(startReports.reportedAt), desc(startReports.id))
            .limit(1)
            .then((rows) => rows.at(0)),
      page === "manager" ? (startRequest ?? latestStartRequest(db)) : null,
      page === "manager" ? shownPlannedStarts(db) : [],
      page === "fund" ? countExpenses(db) : "",
      page === "session" ? recordCounts(db) : "",
    ]);
  return [
    latest?.id ?? "",
    latest?.status ?? "",
    page === "manager" ? "" : (latest?.summary ?? ""),
    latest === undefined || page === "manager"
      ? ""
      : await loadOrdersStamp(db, latest.id),
    report?.id ?? "",
    request?.id ?? "",
    // A session that begins or resumes already changes the latest session's id or status above, so the phase here is computed without the time of the last session start.
    request === null ? "" : startRequestPhase(request, new Date(), null),
    planned
      .map(({ id, state, reason }) => `${id}:${state}:${reason}`)
      .join(","),
    String(expenses),
    records,
  ].join("|");
}
