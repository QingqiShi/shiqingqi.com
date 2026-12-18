import type {
  InvestmentCase,
  ScreenCriteriaVersion,
} from "../decisions/decisions-schema.ts";
import { exchangeDate } from "../market/exchange-date.ts";
import type {
  MarketProvider,
  MarketScreen,
  ScreenCondition,
  ScreenCriteria,
  ScreenedStock,
} from "../market/types.ts";
import { MARKET_TIME_ZONE } from "../trading-terms.ts";

export interface ScreenRow extends ScreenedStock {
  held: boolean;
  /** What the team's current case says; null when the team has no case on the stock. */
  case: CurrentCase | null;
}

/** The portfolio manager's conditions, as the screen states them. */
export interface ShownScreenCriteria {
  /** The day they were written, in New York. */
  writtenOn: string;
  conditions: ScreenCondition[];
  moverMovePct: number;
  moverMinMarketValueUsd: number;
  reason: string;
}

export interface ScreenLists {
  /** The date of the trading session that the moves are from. */
  sessionDate: string | null;
  /** `total` counts every stock that passed; `stocks` holds those that the source gave, the largest first. */
  standing: { stocks: ScreenRow[]; total: number };
  movers: {
    stocks: ScreenRow[];
    total: number;
  };
}

export interface SessionScreen {
  /** Null when the portfolio manager has set no conditions. */
  criteria: ShownScreenCriteria | null;
  /** Null when there are no conditions, or when the market data source failed or did not answer in time. */
  lists: ScreenLists | null;
}

type CurrentCase = Pick<InvestmentCase, "decision">;

type CriteriaVersion = Omit<
  ScreenCriteriaVersion,
  "id" | "teamSessionId" | "writtenBy"
>;

async function runScreen(
  provider: Pick<MarketProvider, "screen">,
  criteria: ScreenCriteria,
  deadlineMs: number,
): Promise<MarketScreen | null> {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      provider.screen(criteria),
      new Promise<never>((_, reject) => {
        deadline = setTimeout(() => {
          reject(new Error("The source did not answer in time."));
        }, deadlineMs);
      }),
    ]);
  } catch (error) {
    console.error("Could not read the screen.", error);
    return null;
  } finally {
    clearTimeout(deadline);
  }
}

/**
 * The fund's screen for a session's first message, or for the answer to
 * `get_screen`: the portfolio manager's conditions, every stock that
 * passes them and every stock that moved sharply in the latest trading
 * session, as many as the source gives, and each stock with whether the fund
 * holds it and what the team's current case says. No stock is left out
 * because the team has a case on it, and nothing records which stocks the
 * team has read. With no conditions, the source is not asked.
 */
export async function loadSessionScreen(
  provider: Pick<MarketProvider, "screen">,
  {
    criteria,
    held,
    cases,
    deadlineMs = 30_000,
  }: {
    /** The current conditions; null when the portfolio manager has set none. */
    criteria: CriteriaVersion | null;
    held: ReadonlySet<string>;
    /** The current case of each stock that has one, by symbol. */
    cases: ReadonlyMap<string, CurrentCase>;
    /** How long the source may take before the screen goes without its lists. */
    deadlineMs?: number;
  },
): Promise<SessionScreen> {
  if (criteria === null) return { criteria: null, lists: null };
  const shown: ShownScreenCriteria = {
    writtenOn: exchangeDate(criteria.writtenAt, MARKET_TIME_ZONE),
    conditions: criteria.conditions,
    moverMovePct: criteria.moverMovePct,
    moverMinMarketValueUsd: criteria.moverMinMarketValueUsd,
    reason: criteria.reason,
  };
  const screen = await runScreen(provider, criteria, deadlineMs);
  if (screen === null) return { criteria: shown, lists: null };
  const row = (stock: ScreenedStock): ScreenRow => ({
    ...stock,
    held: held.has(stock.symbol),
    case: cases.get(stock.symbol) ?? null,
  });
  return {
    criteria: shown,
    lists: {
      sessionDate: screen.sessionDate,
      standing: {
        stocks: screen.standing.stocks.map(row),
        total: screen.standing.total,
      },
      movers: {
        stocks: screen.movers.stocks.map(row),
        total: screen.movers.total,
      },
    },
  };
}
