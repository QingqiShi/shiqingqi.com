import { and, count, desc, eq, gte, lt } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import { loadTeam } from "../agents/load-team.ts";
import { getInvestorNotes } from "../desk/get-investor-notes.ts";
import { orderNotes, orders, teamSessions } from "../fund-schema.ts";
import { addDays } from "../ledger/add-days.ts";
import { navClose } from "../ledger/nav-close.ts";
import { roundCents } from "../ledger/round-cents.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import { listReminders } from "../reminders/list-reminders.ts";
import {
  agentTotals,
  loadSessionExpenses,
} from "../team-expenses/load-session-expenses.ts";
import {
  largestFirst,
  totalExpenses,
} from "../team-expenses/total-expenses.ts";
import { listTeamSessions } from "../team-sessions/list-team-sessions.ts";
import {
  plannedSession,
  waitingPlannedStarts,
} from "../team-start/plan-start.ts";
import { agentStatus } from "../trading/agent-status.ts";
import { getOrders, type AgentOrder } from "../trading/get-orders.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";
import type { Order, Agent } from "../types.ts";
import { getBook } from "./get-book.ts";

/** An order in one line: no rationale and no other long text. */
export interface StatusOrder {
  id: string;
  symbol: string;
  side: Order["side"];
  quantity: number;
  /** The shares recorded as filled so far. */
  filledQuantity: number;
  limitPrice: number;
  validUntil: string;
  status: string;
}

function statusOrder(order: AgentOrder): StatusOrder {
  return {
    id: order.id,
    symbol: order.symbol,
    side: order.side,
    quantity: order.quantity,
    filledQuantity: order.filledQuantity,
    limitPrice: order.limitPrice,
    validUntil: order.validUntil,
    status: agentStatus(order.status),
  };
}

/**
 * When the team session before `teamSessionId` began, or when the latest
 * team session began if `teamSessionId` is null; undefined when there is no
 * such team session.
 */
export async function previousSessionBegan(
  db: FundDb,
  teamSessionId: string | null,
): Promise<Date | undefined> {
  const current =
    teamSessionId === null
      ? undefined
      : (
          await db
            .select({ openedAt: teamSessions.openedAt })
            .from(teamSessions)
            .where(eq(teamSessions.id, teamSessionId))
        ).at(0);
  const previous = (
    await db
      .select({ openedAt: teamSessions.openedAt })
      .from(teamSessions)
      .where(
        current === undefined
          ? undefined
          : lt(teamSessions.openedAt, current.openedAt),
      )
      .orderBy(desc(teamSessions.openedAt))
      .limit(1)
  ).at(0);
  return previous?.openedAt;
}

/**
 * The expenses with their total: of each agent on the team, by agent id,
 * highest first, and of the agents that left the team, in one sum.
 */
function byAgent(
  expenses: Record<string, number>,
  onTeam: ReadonlySet<string>,
) {
  const former = Object.entries(expenses)
    .filter(([agentId]) => !onTeam.has(agentId))
    .map(([, usd]) => usd);
  return {
    total: totalExpenses(expenses),
    byAgent: Object.fromEntries(
      largestFirst(expenses)
        .filter((agentId) => onTeam.has(agentId))
        .map((agentId) => [agentId, roundCents(expenses[agentId])]),
    ),
    ...(former.length === 0
      ? {}
      : { formerTeam: roundCents(former.reduce((a, b) => a + b, 0)) }),
  };
}

/** How many notes the trading desk left on orders since `since`, all of them when it is undefined, except those of the former team and on its orders. */
export async function deskNotesSince(
  db: FundDb,
  since: Date | undefined,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(orderNotes)
    .innerJoin(orders, eq(orders.id, orderNotes.orderId))
    .where(
      and(
        eq(orderNotes.archived, false),
        eq(orders.archived, false),
        since === undefined ? undefined : gte(orderNotes.createdAt, since),
      ),
    );
  return row.n;
}

/**
 * A short summary of where the fund stands now, for one agent: the book as
 * of now (the closes up to today), with its NAV and the close that NAV is
 * as of; every open order; how many notes the trading desk left on orders,
 * and the investor wrote to the portfolio manager, since the previous team
 * session began (the one before `teamSessionId`, or the latest when it is null);
 * the agent's own reminders, each marked when it is due; the planned sessions
 * that wait to start; and the team's
 * expenses since the fund's start, with the fund's net value and its return
 * against the S&P 500.
 */
export async function getStatus(
  db: FundDb,
  {
    agent,
    teamSessionId = null,
    now = new Date(),
  }: { agent: Pick<Agent, "id">; teamSessionId?: string | null; now?: Date },
) {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const book = await getBook(db, { date: addDays(today, 1), asOf: today });
  const sessions = await listTeamSessions(db);
  const expenses =
    book.startedOn === null
      ? []
      : await loadSessionExpenses(db, { from: book.startedOn });
  const latestClosed = sessions.findLast(
    (session) => session.status === "closed" && !session.archived,
  );
  const onTeam = new Set((await loadTeam(db)).team.map(({ id }) => id));
  const openOrders = await getOrders(db, { status: ["open"] }, { now });
  const { total: _total, ...allSessions } = byAgent(
    agentTotals(expenses),
    onTeam,
  );
  const reminders = await listReminders(db, { agent: agent.id });
  const since = await previousSessionBegan(db, teamSessionId);
  return {
    date: today,
    nav: book.nav,
    navAsOfClose: navClose(book.positions),
    cash: book.cash,
    teamExpenses: {
      total: book.teamExpenses,
      ...allSessions,
      latestClosedSession:
        latestClosed === undefined
          ? null
          : {
              key: latestClosed.key,
              ...byAgent(agentTotals(expenses, latestClosed.id), onTeam),
            },
    },
    netValue: book.netValue,
    startedOn: book.startedOn,
    returnSinceStartPct:
      book.returnPct === null ? null : roundCents(book.returnPct),
    sp500ReturnSinceStartPct:
      book.benchmarkReturnPct === null
        ? null
        : roundCents(book.benchmarkReturnPct),
    positions: book.positions.map((position) => ({
      symbol: position.symbol,
      shares: position.quantity,
      cost: position.cost,
      marketValue: position.marketValue,
      lots: position.lots.map((lot) => ({
        shares: lot.quantity,
        cost: roundCents(lot.quantity * lot.costPerShare),
        marketValue: lot.marketValue,
        sellableOn: lot.sellableOn,
      })),
      ...(position.note === undefined ? {} : { note: position.note }),
      ...(position.unconfirmedSplitNote === undefined
        ? {}
        : { unconfirmedSplitNote: position.unconfirmedSplitNote }),
    })),
    unconfirmedSplits: book.unconfirmedSplits.map((split) => ({
      symbol: split.symbol,
      date: split.date,
      ratio: `${String(split.numerator)} for ${String(split.denominator)}`,
      sharesBefore: split.sharesBefore,
      sharesAfter: split.sharesAfter,
      cashForFraction: split.cashUsd,
    })),
    orders: openOrders.toReversed().map(statusOrder),
    notesFromTheTradingDeskSincePreviousSession: await deskNotesSince(
      db,
      since,
    ),
    notesFromTheInvestorSincePreviousSession: (
      await getInvestorNotes(db, teamSessionId)
    ).length,
    reminders: reminders.map((reminder) => ({
      id: reminder.id,
      dueOn: reminder.dueOn,
      due: reminder.dueOn <= today,
      body: reminder.body,
    })),
    plannedSessions: (await waitingPlannedStarts(db, now)).map(plannedSession),
  };
}
