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

/** One step in the chain of cause and effect of a view, with its evidence. A fact step's evidence gives its sources. */
export interface ViewStep {
  step: string;
  evidence: string;
  kind: "fact" | "judgement";
}

/** The step of a view's chain that is most likely to be wrong: its position in the chain, from 1, and why. */
export interface WeakestLink {
  step: number;
  why: string;
}

/** An early sign to watch for a view, with the reading that would show the view wrong, and the date to check it. */
export interface ViewSignal {
  signal: string;
  checkBy: string;
}

/** The weight of an ideal portfolio that rests on one view: the sum of the weights of its stocks whose current case names the view. `held` is false when the view was dropped by the time the portfolio was written. */
export interface ViewWeight {
  view: string;
  weight: number;
  held: boolean;
}

/** How the weight of an ideal portfolio rests on the views. A stock whose case names two views counts in both. `onNoView` is the weight of the stocks whose case names no view. */
export interface ViewWeights {
  byView: ViewWeight[];
  onNoView: number;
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
    /** Why the market is wrong. A pass has it only when the writer thinks the market is wrong and still passes, and then it has `edgeKind` too. */
    whyWrong: text("why_wrong"),
    /** `fact`: the market has a fact wrong. `price`: sellers who must sell, or who look only at the short term, push the price. `view`: the market misjudges how a business or an industry will change, as one of the views in `views` says. */
    edgeKind: text("edge_kind", { enum: ["fact", "price", "view"] }),
    /** The names of the views that the case rests on. Each was a current view that was held when the case was written. */
    views: jsonb("views").$type<string[]>().notNull().default([]),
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
      "investment_cases_edge_check",
      sql`(${t.decision} = 'pass' or ${t.whyWrong} is not null) and (${t.whyWrong} is null) = (${t.edgeKind} is null)`,
    ),
    check(
      "investment_cases_pass_reason_check",
      sql`(${t.decision} = 'pass') = (${t.passReason} is not null)`,
    ),
    check("investment_cases_price_check", sql`${t.priceAtWriting} > 0`),
    check(
      "investment_cases_views_check",
      sql`jsonb_typeof(${t.views}) = 'array' and jsonb_array_length(${t.views}) <= 3 and (${t.edgeKind} <> 'view' or jsonb_array_length(${t.views}) >= 1)`,
    ),
    outcomeCheck("investment_cases_outcome_check", t),
  ],
);

/**
 * One version of a view: a judgement of how businesses or an industry will
 * change over the coming years, which decides which of them win. It is a
 * chain of cause and effect with the evidence for each step, the step most
 * likely to be wrong, the earliest signals that would show it wrong, what
 * today's prices imply, and the strongest case against it with the answer.
 * Rows are only added: the newest version of a name is the current view.
 * The outcome is set later, on the version it judges, once `checkOn` has
 * come (`scoreView`).
 */
export const investmentViews = pgTable(
  "investment_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** A key such as `grid-storage-demand`: trimmed, lowercase, with hyphens for spaces. */
    name: text("name").notNull(),
    /** The view's heading for a reader, in a few plain words. Null on versions written before views had titles. */
    title: text("title"),
    /** 1 for a view's first version, then one more for each new version. */
    version: integer("version").notNull(),
    status: text("status", { enum: ["held", "dropped"] }).notNull(),
    writtenAt: writtenAt(),
    teamSessionId: uuid("team_session_id").references(() => teamSessions.id),
    writtenBy: text("written_by").notNull(),
    claim: text("claim").notNull(),
    marketBelieves: text("market_believes").notNull(),
    chain: jsonb("chain").$type<ViewStep[]>().notNull(),
    weakestLink: jsonb("weakest_link").$type<WeakestLink>().notNull(),
    signals: jsonb("signals").$type<ViewSignal[]>().notNull(),
    checkOn: day("check_on").notNull(),
    /** The writer's probability that the claim comes true. */
    confidence: doublePrecision("confidence").notNull(),
    counterCase: text("counter_case"),
    counterAnswer: text("counter_answer"),
    dropReason: text("drop_reason"),
    ...outcomeColumns(),
  },
  (t) => [
    unique("investment_views_name_version_key").on(t.name, t.version),
    index("investment_views_team_session_id_idx").on(t.teamSessionId),
    check(
      "investment_views_text_check",
      sql`${t.name} <> '' and btrim(${t.claim}) <> '' and btrim(${t.marketBelieves}) <> ''`,
    ),
    check(
      "investment_views_title_check",
      sql`${t.title} is null or btrim(${t.title}) <> ''`,
    ),
    check(
      "investment_views_chain_check",
      sql`jsonb_typeof(${t.chain}) = 'array' and jsonb_array_length(${t.chain}) between 2 and 8`,
    ),
    check(
      "investment_views_weakest_link_check",
      sql`jsonb_typeof(${t.weakestLink} -> 'step') = 'number' and (${t.weakestLink} ->> 'step')::int between 1 and jsonb_array_length(${t.chain})`,
    ),
    check(
      "investment_views_signals_check",
      sql`jsonb_typeof(${t.signals}) = 'array' and jsonb_array_length(${t.signals}) between 1 and 3`,
    ),
    check(
      "investment_views_confidence_check",
      sql`${t.confidence} >= 0 and ${t.confidence} <= 1`,
    ),
    check(
      "investment_views_drop_reason_check",
      sql`(${t.status} = 'dropped') = (${t.dropReason} is not null)`,
    ),
    check(
      "investment_views_counter_case_check",
      sql`${t.status} = 'dropped' or (${t.counterCase} is not null and ${t.counterAnswer} is not null)`,
    ),
    outcomeCheck("investment_views_outcome_check", t),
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
 * cash, written once in a team session from the cases, with how it settled
 * each difference between it and the book. Sessions no longer write one;
 * the rows stay for the journal of the sessions that did.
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
    /** How the portfolio follows from the views, and where views pull against each other. */
    rationale: text("rationale").notNull(),
    /** How the weights rest on the views, as the server worked it out at writing. Null for a portfolio written before cases named views. */
    viewWeights: jsonb("view_weights").$type<ViewWeights>(),
    differences: jsonb("differences").$type<Difference[]>(),
    /** True when the server left the fund's weights in each stock out of every answer until this portfolio was written. */
    weightsWithheldUntilWritten: boolean("weights_withheld_until_written")
      .notNull()
      .default(false),
  },
  (t) => [
    check("ideal_portfolios_rationale_check", sql`btrim(${t.rationale}) <> ''`),
  ],
);

export type InvestmentCase = typeof investmentCases.$inferSelect;
export type InvestmentView = typeof investmentViews.$inferSelect;
export type CashView = typeof cashViews.$inferSelect;
export type IdealPortfolio = typeof idealPortfolios.$inferSelect;

export const decisionsSchema = {
  investmentCases,
  investmentViews,
  cashViews,
  idealPortfolios,
};
