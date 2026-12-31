import { eq } from "drizzle-orm";
import type { FundDb } from "#src/db/types.ts";
import type { Confidence } from "../decisions/confidence-levels.ts";
import {
  investmentCases,
  investmentViews,
  type InvestmentCase,
  type InvestmentView,
} from "../decisions/decisions-schema.ts";
import {
  dailyBars,
  dividends,
  instruments,
  teamSessions,
  orders,
  splits,
} from "../fund-schema.ts";
import { upsertInstruments } from "../market/upsert-instruments.ts";
import type { TeamSession, Order } from "../types.ts";

const TEST_STOCKS = [
  "AAPL",
  "NVDA",
  "MSFT",
  "HON",
  "WDC",
  "SNDK",
  "INTC",
  "JPM",
  "XOM",
  "BRK-B",
  "BF-B",
];

let seededTeamSessions = 0;

/** Test data, written straight to the tables, as a refresh or a team session would write it. */
export const seed = {
  /** The benchmark and the stocks the tests trade, with the rows that a stock gets when its prices are first fetched. */
  instruments: async (db: FundDb) => {
    await upsertInstruments(db);
    await db
      .insert(instruments)
      .values(
        TEST_STOCKS.map((symbol) => ({
          symbol,
          kind: "stock" as const,
          name: `${symbol} Inc.`,
          sector: null,
          industry: null,
        })),
      )
      .onConflictDoNothing();
  },

  /** Closes as traded on their dates, as a refresh stores them. */
  closes: async (
    db: FundDb,
    symbol: string,
    closes: readonly (readonly [string, number])[],
  ) => {
    await db
      .insert(dailyBars)
      .values(closes.map(([date, close]) => ({ symbol, date, close })));
  },

  split: async (
    db: FundDb,
    split: {
      symbol: string;
      date: string;
      numerator: number;
      denominator: number;
    },
    fetchedAt = new Date("2026-12-31T23:00:00Z"),
  ) => {
    await db.insert(splits).values({ ...split, source: "test", fetchedAt });
  },

  dividend: async (
    db: FundDb,
    dividend: { symbol: string; exDate: string; amount: number },
    fetchedAt = new Date("2026-12-31T23:00:00Z"),
  ) => {
    await db
      .insert(dividends)
      .values({ ...dividend, source: "test", fetchedAt });
  },

  teamSession: async (
    db: FundDb,
    date: string,
    status: TeamSession["status"] = "closed",
  ): Promise<TeamSession> => {
    // The session opens on its own date. Opening at the wall clock instead
    // would put a session of a past date after every fixed `now` that the
    // tests use, once real time passes that `now`. Each seeded session opens
    // a millisecond after the previous seeded one, so that the sessions of
    // one date keep the order in which they were seeded.
    seededTeamSessions += 1;
    const openedAt = new Date(
      Date.parse(`${date}T13:00:00Z`) + seededTeamSessions,
    );
    const [row] = await db
      .insert(teamSessions)
      .values({ date, status, openedAt })
      .returning();
    return row;
  },

  order: async (
    db: FundDb,
    order: Pick<
      Order,
      | "teamSessionId"
      | "symbol"
      | "side"
      | "quantity"
      | "limitPrice"
      | "placedFor"
      | "validUntil"
    > &
      Partial<Order>,
  ): Promise<Order> => {
    const [row] = await db
      .insert(orders)
      .values({
        status: "open",
        unfilledPlan: "Let it lapse and look again.",
        ...order,
      })
      .returning();
    return row;
  },

  /**
   * A new version of a stock's case, which becomes its current case, in the
   * fields of its decision. By default it says own, with a bear case and an
   * answer to it, and names the main risk `test-risk`. The stock needs an
   * instrument row.
   */
  investmentCase: async (
    db: FundDb,
    symbol: string,
    {
      decision = "own",
      conclusion = "[made-up] The fund expects this company to grow for longer than most investors think.",
      mainRisk = "test-risk",
      views = [],
      bearCase = "[made-up] The product could lose share.",
      bearAnswer = "[made-up] The contracts run for years.",
    }: {
      decision?: InvestmentCase["decision"];
      conclusion?: string | null;
      mainRisk?: string;
      views?: string[];
      bearCase?: string | null;
      bearAnswer?: string | null;
    } = {},
  ): Promise<InvestmentCase> => {
    const existing = await db
      .select({ version: investmentCases.version })
      .from(investmentCases)
      .where(eq(investmentCases.symbol, symbol));
    const version =
      existing.reduce((most, row) => Math.max(most, row.version), 0) + 1;
    const fields =
      decision === "own"
        ? {
            marketBelieves: "[made-up] The market believes sales will fall.",
            bet: "[made-up] Sales will rise, because the orders are already booked.",
            proof: "[made-up] The next quarterly report.",
            proofBy: "2027-06-30",
            wrongIf: [
              { condition: "[made-up] Sales fall 10%.", checkBy: null },
            ],
            downsidePrice: 100,
            downsideBy: "2027-06-30",
            basePrice: 250,
            baseBy: "2027-06-30",
            upsidePrice: 400,
            upsideBy: "2027-06-30",
            confidence: "medium" as const,
            mainRisk,
            views,
            bearCase,
            bearAnswer,
          }
        : decision === "watch"
          ? {
              watchReason: "[made-up] Its new line could double its sales.",
              waitingFor: [
                {
                  condition: "[made-up] The price falls below 150.",
                  checkBy: null,
                },
              ],
              views,
            }
          : {
              passReason: "[made-up] Too dear.",
              lookAgainIf: ["[made-up] The price falls below 120."],
            };
    const [row] = await db
      .insert(investmentCases)
      .values({
        symbol,
        version,
        decision,
        conclusion,
        writtenBy: "pm",
        ...fields,
        priceAtWriting: 200,
        priceDate: "2026-05-29",
      })
      .returning();
    return row;
  },

  /**
   * A new version of a made-up view, which becomes its current version. By
   * default it is held, with a counter case and an answer to it.
   */
  view: async (
    db: FundDb,
    name: string,
    {
      status = "held",
      confidence = "medium",
    }: { status?: InvestmentView["status"]; confidence?: Confidence } = {},
  ): Promise<InvestmentView> => {
    const existing = await db
      .select({ version: investmentViews.version })
      .from(investmentViews)
      .where(eq(investmentViews.name, name));
    const version =
      existing.reduce((most, row) => Math.max(most, row.version), 0) + 1;
    const [row] = await db
      .insert(investmentViews)
      .values({
        name,
        version,
        status,
        writtenBy: "pm",
        claim: "[made-up] Bakeries switch to electric ovens by 2030.",
        marketBelieves:
          "[made-up] Oven makers trade as if orders stay flat for years.",
        reasoning: {
          steps: [
            {
              id: "running-costs",
              label: "[made-up] Electric ovens run cheaper",
              area: "Energy",
              figure: "-30%",
              step: "[made-up] Electric ovens cost less to run.",
              evidence: "[made-up] A survey of bakery power bills.",
              kind: "fact",
              push: "up",
              view: null,
            },
            {
              id: "replacement",
              label: "[made-up] Bakeries replace ovens",
              area: "Bakeries",
              figure: null,
              step: "[made-up] Bakeries replace ovens once running costs cross.",
              evidence: "[made-up] The survey's payback times.",
              kind: "judgement",
              push: "up",
              view: null,
            },
          ],
          links: [
            {
              from: "running-costs",
              to: "replacement",
              how: "[made-up] The savings pay for a new oven.",
            },
            {
              from: "replacement",
              to: "conclusion",
              how: "[made-up] Each new oven is electric.",
            },
          ],
          lines: [
            {
              name: "Costs",
              title: "[made-up] Electric ovens pay for themselves",
              story:
                "[made-up] They cost less to run, so a bakery saves enough to buy one.",
              steps: ["running-costs", "replacement"],
            },
          ],
          ifWrong: null,
          weakest: {
            step: "replacement",
            from: null,
            why: "[made-up] Ovens last a long time.",
          },
          weighing: "[made-up] Nothing holds the savings back for long.",
        },
        signals: [
          {
            signal: "[made-up] Oven orders fall two quarters running.",
            checkBy: "2027-03-31",
          },
        ],
        checkOn: "2027-12-31",
        confidence,
        counterCase:
          status === "held" ? "[made-up] Bakers keep old ovens." : null,
        counterAnswer:
          status === "held" ? "[made-up] Power is their largest cost." : null,
        dropReason: status === "dropped" ? "[made-up] Power got dearer." : null,
      })
      .returning();
    return row;
  },
};
