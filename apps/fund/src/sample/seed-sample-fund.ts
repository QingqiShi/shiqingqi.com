import { runTransaction } from "@tuja/server-db/run-transaction";
import type { FundDb } from "#src/db/types.ts";
import {
  investmentCases,
  investmentViews,
} from "#src/fund/decisions/decisions-schema.ts";
import { investorNotes } from "#src/fund/desk/investor-notes-schema.ts";
import {
  cashEntries,
  files,
  orders,
  teamSessions,
} from "#src/fund/fund-schema.ts";
import { addDays } from "#src/fund/ledger/add-days.ts";
import { addTradingDays } from "#src/fund/market/add-trading-days.ts";
import { benchmarkQuote } from "#src/fund/market/benchmark-quote.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { isTradingDay } from "#src/fund/market/is-trading-day.ts";
import { marketOpen } from "#src/fund/market/market-open.ts";
import type { MarketProvider } from "#src/fund/market/types.ts";
import {
  MADE_UP_DEPOSIT,
  putStartingDeposit,
} from "#src/fund/testing/put-starting-deposit.ts";
import { MARKET_TIME_ZONE } from "#src/fund/trading-terms.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { sampleMarketProvider } from "./sample-market-provider.ts";
import { samplePlayer } from "./sample-player.ts";
import { sampleSessions } from "./sample-sessions.ts";
import { sampleTranslations } from "./sample-translations.ts";

const SESSION_MS = 2 * 3_600_000;

/** The names that the team gives as keys, which the pages show as words. */
const NAMES: Readonly<Record<string, string>> = {
  "grid-bottleneck": "电网瓶颈",
  "ai-spending-slows": "AI 投资放慢",
  "insurers-pay-less": "保险少付钱",
  "ai-replaces-software": "AI 取代软件",
  "families-spend-less": "家庭少花钱",
};

async function isEmptyFund(db: FundDb): Promise<boolean> {
  for (const table of [
    cashEntries,
    teamSessions,
    investmentCases,
    investmentViews,
    investorNotes,
    orders,
    files,
  ]) {
    if ((await db.$count(table)) > 0) return false;
  }
  return true;
}

/** The latest trading day whose sample session is over at `now`. */
function lastSessionDate(now: Date): string {
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const isOver =
    isTradingDay(today) &&
    now.getTime() > marketOpen(today).getTime() + SESSION_MS;
  return isOver ? today : addTradingDays(today, -1);
}

function noSource(): Promise<never> {
  return Promise.reject(new Error("The sample asked for a real price."));
}

/** Stands behind the sample's market while it is seeded, so that a symbol without an invented price fails the seed instead of reaching the network. */
const NO_SOURCE: MarketProvider = {
  source: "none",
  priceHistory: noSource,
  profile: noSource,
  latestDividendDates: noSource,
  quotes: noSource,
  screen: noSource,
};

/**
 * Gives an empty local fund four months of made-up history: a deposit,
 * sessions, orders, fills and research about companies that do not exist. It
 * plays them through the functions that the team's tools run, so the book is
 * one that the app itself could have made. It writes all of it or nothing.
 * `mark` runs just before the commit with the date of the last session. False
 * when the fund already has data.
 */
export async function seedSampleFund(
  db: FundDb,
  { now, mark }: { now: Date; mark: (lastSession: string) => void },
): Promise<boolean> {
  if (!(await isEmptyFund(db))) return false;
  const lastSession = lastSessionDate(now);
  const provider = sampleMarketProvider(NO_SOURCE, lastSession);
  const translations = sampleTranslations();
  for (const [key, chinese] of Object.entries(NAMES)) {
    translations.words(keyWords(key), chinese);
  }
  const sessions = sampleSessions({
    words: translations.words,
    after: (days) => addDays(lastSession, days),
  });
  await runTransaction(db, async (tx) => {
    const player = samplePlayer(tx, { lastSession, provider, translations });
    const firstDay = addTradingDays(lastSession, -sessions[0].daysBefore);
    const benchmark = await benchmarkQuote(provider, { date: firstDay, now });
    await putStartingDeposit(tx, {
      date: addTradingDays(firstDay, -1),
      ...MADE_UP_DEPOSIT,
      benchmark,
    });
    await player.backDate(benchmark.pricedAt);
    for (const session of sessions) await player.playSession(session);
    await player.refreshPrices(now);
    await translations.store(tx);
    mark(lastSession);
  });
  return true;
}
