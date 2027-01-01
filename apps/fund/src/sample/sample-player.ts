import { eq, sql } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import {
  fetchCasePrice,
  writeFetchedCase,
  type CaseInput,
  type OwnCaseInput,
  type PassCaseInput,
  type WatchCaseInput,
} from "#src/fund/decisions/write-fetched-case.ts";
import {
  fetchBenchmarkClose,
  writeFetchedCashView,
} from "#src/fund/decisions/write-fetched-cash-view.ts";
import { writeView, type ViewInput } from "#src/fund/decisions/write-view.ts";
import {
  fillLine,
  recordFill,
  type FillValues,
} from "#src/fund/desk/record-fill.ts";
import {
  cashEntries,
  fills,
  messageLogEntries,
  orders,
  tradeLogEntries,
} from "#src/fund/fund-schema.ts";
import { commission } from "#src/fund/ledger/commission.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { bookSymbols } from "#src/fund/market/book-symbols.ts";
import { latestClose } from "#src/fund/market/latest-close.ts";
import { marketOpen } from "#src/fund/market/market-open.ts";
import { refreshMarketData } from "#src/fund/market/refresh-market-data.ts";
import type { MarketProvider } from "#src/fund/market/types.ts";
import { addToMessageLog } from "#src/fund/message-log/add-to-message-log.ts";
import { formatPrice, formatUsd } from "#src/fund/orders/format-price.ts";
import { recordTeamExpenses } from "#src/fund/team-expenses/record-team-expenses.ts";
import { teamExpenses } from "#src/fund/team-expenses/team-expenses-schema.ts";
import { closeTeamSession } from "#src/fund/team-sessions/close-team-session.ts";
import { openTeamSession } from "#src/fund/team-sessions/open-team-session.ts";
import { writeSummary } from "#src/fund/team-sessions/write-summary.ts";
import { tradeLogText } from "#src/fund/trade-log/trade-log-text.ts";
import { placeOrder } from "#src/fund/trading/place-order.ts";
import type { Order } from "#src/fund/types.ts";
import { sampleClose } from "./sample-market-provider.ts";
import type { SampleSession } from "./sample-sessions.ts";
import type { SampleTranslations } from "./sample-translations.ts";

const MINUTE_MS = 60_000;
const PM = { id: "pm", role: "pm", name: "基金经理" };
/** How far a limit lies above the last close. */
const LIMIT_ROOM = 0.01;

/** What the manager of the sample fund does in a session. Each step runs the function that the tool of the real manager runs, and takes a few minutes of the session. */
export interface SampleManager {
  note: (body: string) => Promise<void>;
  view: (input: ViewInput) => Promise<void>;
  own: (input: OwnCaseInput) => Promise<void>;
  watch: (input: WatchCaseInput) => Promise<void>;
  pass: (input: PassCaseInput) => Promise<void>;
  cash: (view: string, checkOn: string) => Promise<void>;
  buy: (symbol: string, quantity: number) => Promise<void>;
}

/** Plays the sample's sessions one after another, each on its own day, with the clock of that day. */
export function samplePlayer(
  db: FundDb,
  {
    lastSession,
    provider,
    translations: { words, chineseOf },
  }: {
    lastSession: string;
    provider: MarketProvider;
    translations: SampleTranslations;
  },
) {
  /** Gives the rows that the database just dated itself the time of the sample. The whole sample is one transaction, so those rows all carry its `now()`. */
  async function backDate(createdAt: Date) {
    for (const table of [
      cashEntries,
      fills,
      messageLogEntries,
      orders,
      teamExpenses,
      tradeLogEntries,
    ]) {
      await db
        .update(table)
        .set({ createdAt })
        .where(eq(table.createdAt, sql`now()`));
    }
  }

  /** One symbol at a time, because the refresh of several uses several connections and a transaction has one. */
  async function refreshPrices(now: Date) {
    for (const { symbol } of await bookSymbols(db)) {
      const { failures } = await refreshMarketData(db, {
        now,
        provider,
        symbols: [symbol],
      });
      if (failures.length > 0) {
        throw new Error(
          `The sample has no prices for ${symbol}: ${failures[0].error}`,
        );
      }
    }
  }

  /** The trade log puts the manager's words under a heading of its own, and adds the figures of a fill, so both need a translation too. */
  function translateTradeLog(row: Order, fill: FillValues) {
    words(
      `**${tradeLogText.unfilledPlan}**\n\n${row.unfilledPlan}`,
      `**没成交怎么办**\n\n${chineseOf(row.unfilledPlan)}`,
    );
    words(
      fillLine(row, row, fill).rationale,
      `限价 ${formatPrice(row.limitPrice)}，成交价 ${formatPrice(fill.price)}，佣金 ${formatUsd(fill.fee)}。`,
    );
  }

  async function playSession({
    daysBefore,
    costUsd,
    work,
    summary,
  }: SampleSession) {
    const today = addTradingDays(lastSession, -daysBefore);
    let now = new Date(marketOpen(today).getTime() + 30 * MINUTE_MS);
    await refreshPrices(now);
    const { teamSession } = await openTeamSession(db, { roster: [PM], now });
    await backDate(now);
    const teamSessionId = teamSession.id;
    const placed: Order[] = [];

    async function step<T>(act: (at: Date) => Promise<T>): Promise<T> {
      now = new Date(now.getTime() + 4 * MINUTE_MS);
      const done = await act(now);
      await backDate(now);
      return done;
    }

    const base = { writer: PM, teamSessionId, today };

    const writeCase = (input: CaseInput) =>
      step(async (at) => {
        const written = { ...base, input, now: at };
        const price = await fetchCasePrice(db, { ...written, provider });
        await writeFetchedCase(db, written, price);
      });

    await work({
      note: (body) =>
        step(async () => {
          await addToMessageLog(db, {
            teamSessionId,
            agent: PM,
            kind: "note",
            body,
          });
        }),
      view: (input) =>
        step(async (at) => {
          await writeView(db, { ...base, input, now: at });
        }),
      own: (input) => writeCase({ decision: "own", ...input }),
      watch: (input) => writeCase({ decision: "watch", ...input }),
      pass: (input) => writeCase({ decision: "pass", ...input }),
      cash: (view, checkOn) =>
        step(async (at) => {
          const input = { ...base, view, checkOn, now: at };
          await writeFetchedCashView(
            db,
            input,
            await fetchBenchmarkClose(db, { ...input, provider }),
          );
        }),
      buy: (symbol, quantity) =>
        step(async (at) => {
          const { close } = await latestClose(db, {
            symbol,
            provider,
            now: at,
          });
          placed.push(
            await placeOrder(db, {
              pm: PM,
              teamSessionId,
              symbol,
              side: "buy",
              quantity,
              limitPrice: Math.round(close * (1 + LIMIT_ROOM) * 100) / 100,
              validUntil: addTradingDays(today, 2),
              unfilledPlan: words(
                "Leave it. If the price moves away, look again at the next session.",
                "不追。价格走远了，下次开工再看。",
              ),
              provider,
              now: at,
            }),
          );
        }),
    });

    await step(async (at) => {
      await writeSummary(db, { writer: PM, teamSessionId, text: summary });
      await closeTeamSession(db, teamSessionId, { now: at });
      await recordTeamExpenses(db, [
        {
          teamSession: teamSession.key,
          process: 0,
          agent: PM.id,
          usd: costUsd,
        },
      ]);
    });

    now = new Date(marketOpen(today).getTime() + 6 * 60 * MINUTE_MS);
    for (const row of placed) {
      const price = Math.min(
        sampleClose(row.symbol, today, lastSession),
        row.limitPrice,
      );
      const fill = {
        quantity: row.quantity,
        price,
        fee: commission(row.quantity, price),
        filledOn: today,
      };
      await recordFill(db, { orderId: row.id, ...fill, now });
      await backDate(now);
      translateTradeLog(row, fill);
    }
  }

  return { backDate, refreshPrices, playSession };
}
