import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { day, instruments, teamSessions } from "../fund-schema.ts";

/** A condition that would show a case is wrong, and the date by which it can be checked (null when it has none). */
export interface WrongIf {
  condition: string;
  checkBy: string | null;
}

/** One stock in an ideal portfolio, with its weight as a fraction of the net asset value. */
export interface IdealItem {
  symbol: string;
  weight: number;
}

/** How the portfolio manager settled one difference between the ideal portfolio and the book. */
export type Resolution =
  | { kind: "order"; orderId: string }
  | { kind: "reason"; reason: string; reviewBy: string };

/** A symbol whose weight in the ideal portfolio and in the book differ, as fractions of the net asset value, and how it was settled. */
export interface Difference {
  symbol: string;
  currentWeight: number;
  idealWeight: number;
  resolution: Resolution;
}

function writtenAt() {
  return timestamp("written_at", { withTimezone: true }).notNull().defaultNow();
}

function outcomeColumns() {
  return {
    outcome: text("outcome", { enum: ["right", "wrong"] }),
    outcomeNote: text("outcome_note"),
    outcomeAt: timestamp("outcome_at", { withTimezone: true }),
  };
}

function outcomeCheck(
  name: string,
  t: {
    outcome: unknown;
    outcomeNote: unknown;
    outcomeAt: unknown;
  },
) {
  return check(
    name,
    sql`(${t.outcome} is null) = (${t.outcomeNote} is null) and (${t.outcome} is null) = (${t.outcomeAt} is null)`,
  );
}

/**
 * One version of the team's case on one stock: what the market believes,
 * why the market is wrong, what will show who is right and by when, what
 * would show the case is wrong, three price scenarios and the main risk.
 * Rows are only added: the newest version of a symbol is its current case.
 * A case whose decision is `pass` is kept, and its stock's prices are stored
 * from `priceDate` on (`bookSymbols`), so that the stock can be tracked
 * after the team passed on it. The outcome is set later, on the version it
 * judges, once `proofBy` has come (`scoreCase`).
 */
export const investmentCases = pgTable(
  "investment_cases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol),
    /** 1 for a symbol's first case, then one more for each new version. */
    version: integer("version").notNull(),
    decision: text("decision", { enum: ["own", "watch", "pass"] }).notNull(),
    writtenAt: writtenAt(),
    teamSessionId: uuid("team_session_id").references(() => teamSessions.id),
    writtenBy: text("written_by").notNull(),
    marketBelieves: text("market_believes").notNull(),
    whyWrong: text("why_wrong").notNull(),
    /** `fact`: the market has a fact wrong. `price`: sellers who must sell, or who look only at the short term, push the price. */
    edgeKind: text("edge_kind", { enum: ["fact", "price"] }).notNull(),
    proof: text("proof").notNull(),
    proofBy: day("proof_by").notNull(),
    wrongIf: jsonb("wrong_if").$type<WrongIf[]>().notNull(),
    downsidePrice: doublePrecision("downside_price").notNull(),
    downsideBy: day("downside_by").notNull(),
    basePrice: doublePrecision("base_price").notNull(),
    baseBy: day("base_by").notNull(),
    upsidePrice: doublePrecision("upside_price").notNull(),
    upsideBy: day("upside_by").notNull(),
    /** The writer's probability that the base scenario or better happens. */
    confidence: doublePrecision("confidence").notNull(),
    /** A key such as `china-demand`: trimmed, lowercase, with hyphens for spaces. */
    mainRisk: text("main_risk").notNull(),
    bearCase: text("bear_case"),
    bearAnswer: text("bear_answer"),
    passReason: text("pass_reason"),
    /** The latest close that the server had when the case was written, and its date. */
    priceAtWriting: doublePrecision("price_at_writing").notNull(),
    priceDate: day("price_date").notNull(),
    ...outcomeColumns(),
  },
  (t) => [
    unique("investment_cases_symbol_version_key").on(t.symbol, t.version),
    index("investment_cases_team_session_id_idx").on(t.teamSessionId),
    check(
      "investment_cases_text_check",
      sql`btrim(${t.marketBelieves}) <> '' and btrim(${t.whyWrong}) <> '' and btrim(${t.proof}) <> '' and ${t.mainRisk} <> ''`,
    ),
    check(
      "investment_cases_wrong_if_check",
      sql`jsonb_typeof(${t.wrongIf}) = 'array' and jsonb_array_length(${t.wrongIf}) between 1 and 3`,
    ),
    check(
      "investment_cases_scenarios_check",
      sql`${t.downsidePrice} > 0 and ${t.downsidePrice} <= ${t.basePrice} and ${t.basePrice} <= ${t.upsidePrice}`,
    ),
    check(
      "investment_cases_confidence_check",
      sql`${t.confidence} >= 0 and ${t.confidence} <= 1`,
    ),
    check(
      "investment_cases_pass_reason_check",
      sql`(${t.decision} = 'pass') = (${t.passReason} is not null)`,
    ),
    check("investment_cases_price_check", sql`${t.priceAtWriting} > 0`),
    outcomeCheck("investment_cases_outcome_check", t),
  ],
);

/**
 * A judgement that keeps the fund in cash: what the writer expects the
 * market to do and why, and the date to check it on. Rows are only added.
 * The server records the cash share and the benchmark's close when the view
 * was written, so that the view can be judged against what the market did.
 */
export const cashViews = pgTable(
  "cash_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    writtenAt: writtenAt(),
    teamSessionId: uuid("team_session_id").references(() => teamSessions.id),
    writtenBy: text("written_by").notNull(),
    view: text("view").notNull(),
    checkOn: day("check_on").notNull(),
    /** Cash as a fraction of the net asset value at the latest close. */
    cashShareAtWriting: doublePrecision("cash_share_at_writing").notNull(),
    benchmarkCloseAtWriting: doublePrecision(
      "benchmark_close_at_writing",
    ).notNull(),
    benchmarkCloseDate: day("benchmark_close_date").notNull(),
    ...outcomeColumns(),
  },
  (t) => [
    index("cash_views_written_at_idx").on(t.writtenAt),
    check("cash_views_view_check", sql`btrim(${t.view}) <> ''`),
    outcomeCheck("cash_views_outcome_check", t),
  ],
);

/**
 * The portfolio that the portfolio manager would build if the fund were all
 * cash, written once in a team session from the cases. `differences` stays
 * null until the portfolio manager settles each difference between it and
 * the book (`resolveDifferences`).
 */
export const idealPortfolios = pgTable(
  "ideal_portfolios",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamSessionId: uuid("team_session_id")
      .notNull()
      .unique()
      .references(() => teamSessions.id),
    writtenAt: writtenAt(),
    writtenBy: text("written_by").notNull(),
    /** Each weight is a fraction of the net asset value; cash is the rest. */
    items: jsonb("items").$type<IdealItem[]>().notNull(),
    marketView: text("market_view").notNull(),
    differences: jsonb("differences").$type<Difference[]>(),
    /** True when the server left the fund's weights in each stock out of every answer until this portfolio was written. */
    weightsWithheldUntilWritten: boolean("weights_withheld_until_written")
      .notNull()
      .default(false),
  },
  (t) => [
    check(
      "ideal_portfolios_market_view_check",
      sql`btrim(${t.marketView}) <> ''`,
    ),
  ],
);

export type InvestmentCase = typeof investmentCases.$inferSelect;
export type CashView = typeof cashViews.$inferSelect;
export type IdealPortfolio = typeof idealPortfolios.$inferSelect;

export const decisionsSchema = { investmentCases, cashViews, idealPortfolios };
