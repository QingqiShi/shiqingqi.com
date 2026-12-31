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
import type { ScreenCondition } from "../market/types.ts";
import { CONFIDENCE_LEVELS } from "./confidence-levels.ts";

/** A condition that a case names, and the date by which it can be checked (null when it has none): what would show a case to own wrong, or what a watch case waits for. */
export interface CaseCondition {
  condition: string;
  checkBy: string | null;
}

/** One step in the straight chain of cause and effect that a view had before views had a reasoning map. */
export interface ChainStep {
  step: string;
  evidence: string;
  kind: "fact" | "judgement";
}

/** The step of a straight chain that is most likely to be wrong: its position in the chain, from 1, and why. */
export interface ChainWeakestLink {
  step: number;
  why: string;
}

/** The id that a link gives as its `to` when it leads to the conclusion of the map. No step can have it. */
export const CONCLUSION = "conclusion";

/** One thing that happens, in the map of cause and effect that a view rests on. */
export interface ReasoningStep {
  /** A key that the links use, such as `long-rates`. */
  id: string;
  /** What happens, in a few words, as the map shows it. */
  label: string;
  /** Who does it or where it happens, such as the bond market. Null on a step of a former straight chain. */
  area: string | null;
  /** The one figure that says how much, such as `5.0%`. Null when the step has none. */
  figure: string | null;
  /** What happens, in full. */
  step: string;
  /** The evidence. A fact's evidence gives its sources. */
  evidence: string;
  kind: "fact" | "judgement";
  /** In the view of the whole market, whether the step lifts or presses on share prices; in any other view, whether it speaks for or against the conclusion. `mixed` when it does both. Null on a step of a former straight chain. */
  push: "up" | "down" | "mixed" | null;
  /** The name of the view that works out this step; null when none does. */
  view: string | null;
}

/** One step causes another, or the conclusion. */
export interface ReasoningLink {
  from: string;
  /** The id of a step, or `CONCLUSION`. */
  to: string;
  /** How the one causes the other. Null on a link of a former straight chain. */
  how: string | null;
}

/** What is most likely to be wrong in a map: a step, or the link that leads from the step `from` to `step`. `step` is `CONCLUSION` only with a `from`. */
export interface WeakestPoint {
  step: string;
  from: string | null;
  why: string;
}

/** Steps and the links between them. Every step leads to the one end, `CONCLUSION`. */
export interface CauseMap {
  steps: ReasoningStep[];
  links: ReasoningLink[];
}

/** One line of the reasoning: some steps of the map that lead to the conclusion, told as one short story. */
export interface ReasoningLine {
  /** What the line is about, in a word or two. */
  name: string;
  /** What the line comes to, in one sentence. */
  title: string;
  story: string;
  /** The ids of its steps. */
  steps: string[];
}

/** What has not happened and would turn the conclusion round: a map of its own, which ends in `title`. */
export interface IfWrong extends CauseMap {
  /** What happens instead of the conclusion. */
  title: string;
  story: string;
}

/** The map of cause and effect that a view rests on. Its links may branch, meet and form loops, and every step leads to its one conclusion, which the view's title states. */
export interface Reasoning extends CauseMap {
  /** The two or three lines that decide the conclusion, the most important first. Empty on a version written before maps had them. */
  lines: ReasoningLine[];
  /** Null on a version written before maps had it. */
  ifWrong: IfWrong | null;
  weakest: WeakestPoint;
  /** Why the steps, taken together, lead to this conclusion and not to its opposite. Null on a former straight chain. */
  weighing: string | null;
}

/** A map as its row keeps it. One written before maps had lines has no `lines`, `ifWrong` or `figure`. */
export type StoredReasoning = Omit<Reasoning, "steps" | "lines" | "ifWrong"> & {
  steps: (Omit<ReasoningStep, "figure"> & { figure?: string | null })[];
} & Partial<Pick<Reasoning, "lines" | "ifWrong">>;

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
 * One version of the portfolio manager's case on one stock: a judgement,
 * whose kind is its decision. A case to own says why the fund owns the
 * stock or should buy it: what it bets on, what will show whether it is
 * right and by when, what would show that the bet is lost, three price
 * scenarios and the main risk. A
 * watch case says why the stock could earn a place in the fund and what
 * would make the portfolio manager buy it or drop it. A pass case says why
 * the fund does not own the stock and what would end that reason. A watch
 * or pass version written before the kinds had their own fields has every
 * field of a case to own instead, and the checks accept a version in
 * either form and in no mix of the two. The newest version
 * of a symbol is its current case. The session that wrote a version can
 * still change its words (`editText`), and nothing else in it. The server stores the prices of every
 * stock with a case from `priceDate` on (`bookSymbols`), so that a stock
 * is tracked after the fund passed on it. The outcome is set later, on a
 * version to own, once `proofBy` has come (`scoreCase`).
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
    /** One sentence for the investor: why the fund owns, watches or passed on the stock. Null on a version written before cases had one. */
    conclusion: text("conclusion"),
    marketBelieves: text("market_believes"),
    /** What a case to own bets on: what will happen instead of what the price assumes, and why. On a version with an `edgeKind`, it says why the market is wrong. */
    bet: text("why_wrong"),
    /** Only on a version from before a case named its bet. `fact`: the market has a fact wrong. `price`: sellers who must sell, or who look only at the short term, push the price. `view`: the market misjudges how a business or an industry will change, as one of the views in `views` says. */
    edgeKind: text("edge_kind", { enum: ["fact", "price", "view"] }),
    /** The names of the views that a case to own or a watch case rests on. Each was a current view that was held when the case was written. */
    views: jsonb("views").$type<string[]>().notNull().default([]),
    proof: text("proof"),
    proofBy: day("proof_by"),
    wrongIf: jsonb("wrong_if").$type<CaseCondition[]>(),
    /** The three price scenarios: all given or none. A case to own has them; a watch case may. `downside`: the writer's judgement is wrong. `base`: things go as the market expects. `upside`: the judgement is right. */
    downsidePrice: doublePrecision("downside_price"),
    downsideBy: day("downside_by"),
    basePrice: doublePrecision("base_price"),
    baseBy: day("base_by"),
    upsidePrice: doublePrecision("upside_price"),
    upsideBy: day("upside_by"),
    /** How sure the writer is that the judgement is right and the stock reaches the upside price by its date. Given with the scenarios. */
    confidence: text("confidence", { enum: CONFIDENCE_LEVELS }),
    /** A key such as `china-demand`: trimmed, lowercase, with hyphens for spaces. */
    mainRisk: text("main_risk"),
    bearCase: text("bear_case"),
    bearAnswer: text("bear_answer"),
    /** Why the stock could earn a place in the fund. Only a watch case has it. */
    watchReason: text("watch_reason"),
    /** Only a watch case has it. */
    waitingFor: jsonb("waiting_for").$type<CaseCondition[]>(),
    /** Why the fund does not own the stock. A pass case has it, and only a pass case. */
    passReason: text("pass_reason"),
    /** What would end the pass reason, each a number or an event to check. Only a pass case has it. */
    lookAgainIf: jsonb("look_again_if").$type<string[]>(),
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
      sql`btrim(${t.marketBelieves}) <> '' and btrim(${t.bet}) <> '' and btrim(${t.proof}) <> '' and ${t.mainRisk} <> '' and btrim(${t.watchReason}) <> ''`,
    ),
    check(
      "investment_cases_conclusion_check",
      sql`${t.conclusion} is null or btrim(${t.conclusion}) <> ''`,
    ),
    check(
      "investment_cases_own_check",
      sql`${t.decision} <> 'own' or (${t.marketBelieves} is not null and ${t.bet} is not null and ${t.proof} is not null and ${t.proofBy} is not null and ${t.wrongIf} is not null and ${t.downsidePrice} is not null and ${t.confidence} is not null and ${t.mainRisk} is not null)`,
    ),
    check(
      "investment_cases_kind_check",
      sql`(${t.decision} = 'watch' or (${t.watchReason} is null and ${t.waitingFor} is null)) and (${t.decision} = 'pass' or ${t.lookAgainIf} is null)`,
    ),
    check(
      "investment_cases_watch_check",
      sql`${t.decision} <> 'watch' or (${t.watchReason} is not null and ${t.waitingFor} is not null and num_nonnulls(${t.marketBelieves}, ${t.bet}, ${t.proof}, ${t.proofBy}, ${t.wrongIf}, ${t.mainRisk}) = 0) or (${t.watchReason} is null and ${t.waitingFor} is null and num_nonnulls(${t.marketBelieves}, ${t.bet}, ${t.proof}, ${t.proofBy}, ${t.wrongIf}, ${t.mainRisk}, ${t.downsidePrice}) = 7)`,
    ),
    check(
      "investment_cases_pass_check",
      sql`${t.decision} <> 'pass' or (${t.lookAgainIf} is not null and num_nonnulls(${t.marketBelieves}, ${t.bet}, ${t.proof}, ${t.proofBy}, ${t.wrongIf}, ${t.mainRisk}, ${t.downsidePrice}) = 0) or (${t.lookAgainIf} is null and num_nonnulls(${t.marketBelieves}, ${t.proof}, ${t.proofBy}, ${t.wrongIf}, ${t.mainRisk}, ${t.downsidePrice}) = 6)`,
    ),
    check(
      "investment_cases_wrong_if_check",
      sql`${t.wrongIf} is null or (jsonb_typeof(${t.wrongIf}) = 'array' and jsonb_array_length(${t.wrongIf}) between 1 and 3)`,
    ),
    check(
      "investment_cases_waiting_for_check",
      sql`${t.waitingFor} is null or (jsonb_typeof(${t.waitingFor}) = 'array' and jsonb_array_length(${t.waitingFor}) between 1 and 3)`,
    ),
    check(
      "investment_cases_look_again_if_check",
      sql`${t.lookAgainIf} is null or (jsonb_typeof(${t.lookAgainIf}) = 'array' and jsonb_array_length(${t.lookAgainIf}) between 1 and 3)`,
    ),
    check(
      "investment_cases_scenarios_check",
      sql`num_nonnulls(${t.downsidePrice}, ${t.downsideBy}, ${t.basePrice}, ${t.baseBy}, ${t.upsidePrice}, ${t.upsideBy}, ${t.confidence}) in (0, 7) and (${t.downsidePrice} is null or (${t.downsidePrice} > 0 and ${t.downsidePrice} <= ${t.basePrice} and ${t.basePrice} <= ${t.upsidePrice}))`,
    ),
    check(
      "investment_cases_confidence_check",
      sql`${t.confidence} in ('low', 'medium', 'high')`,
    ),
    check(
      "investment_cases_edge_check",
      sql`${t.edgeKind} is null or ${t.bet} is not null`,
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
 * One version of a view: a judgement of how the whole market, an industry or
 * a group of businesses will change over the coming years. It is a map of
 * cause and effect with the evidence for each step, the step or link most
 * likely to be wrong, the earliest signals that would show it wrong, what
 * today's prices imply, and the strongest case against it with the answer.
 * The newest version of a name is the current view, and the session that
 * wrote it can still change its words (`editText`).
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
    /** The map that the view rests on. Null on versions written before views had one: read every version through `reasoningOf`. */
    reasoning: jsonb("reasoning").$type<StoredReasoning>(),
    /** The straight chain of a version written before views had a map, and its weakest step. */
    chain: jsonb("chain").$type<ChainStep[]>(),
    weakestLink: jsonb("weakest_link").$type<ChainWeakestLink>(),
    /** What the fund does because of the view. The view of the whole market has it. */
    fundDoes: text("fund_does"),
    signals: jsonb("signals").$type<ViewSignal[]>().notNull(),
    checkOn: day("check_on").notNull(),
    /** How sure the writer is that the claim comes true. */
    confidence: text("confidence", { enum: CONFIDENCE_LEVELS }).notNull(),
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
      "investment_views_reasoning_check",
      sql`(${t.reasoning} is null) = (${t.chain} is not null) and (${t.chain} is null) = (${t.weakestLink} is null) and (${t.reasoning} is null or (jsonb_typeof(${t.reasoning} -> 'steps') = 'array' and jsonb_typeof(${t.reasoning} -> 'links') = 'array'))`,
    ),
    check("investment_views_fund_does_check", sql`btrim(${t.fundDoes}) <> ''`),
    check(
      "investment_views_signals_check",
      sql`jsonb_typeof(${t.signals}) = 'array' and jsonb_array_length(${t.signals}) between 1 and 3`,
    ),
    check(
      "investment_views_confidence_check",
      sql`${t.confidence} in ('low', 'medium', 'high')`,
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
 * market to do and why, and the date to check it on. The
 * session that wrote it can still change its words (`editText`).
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
 * The conditions of the fund's screen, which the portfolio manager writes.
 * The newest version is the current one; with no version, the fund runs no
 * screen.
 */
export const screenCriteria = pgTable(
  "screen_criteria",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    writtenAt: writtenAt(),
    teamSessionId: uuid("team_session_id").references(() => teamSessions.id),
    writtenBy: text("written_by").notNull(),
    conditions: jsonb("conditions").$type<ScreenCondition[]>().notNull(),
    moverMovePct: doublePrecision("mover_move_pct").notNull(),
    moverMinMarketValueUsd: doublePrecision(
      "mover_min_market_value_usd",
    ).notNull(),
    reason: text("reason").notNull(),
  },
  (t) => [
    index("screen_criteria_written_at_idx").on(t.writtenAt),
    check(
      "screen_criteria_conditions_check",
      sql`jsonb_typeof(${t.conditions}) = 'array' and jsonb_array_length(${t.conditions}) between 1 and 8`,
    ),
    check(
      "screen_criteria_movers_check",
      sql`${t.moverMovePct} > 0 and ${t.moverMinMarketValueUsd} >= 0`,
    ),
    check("screen_criteria_reason_check", sql`btrim(${t.reason}) <> ''`),
  ],
);

/**
 * A question whose answer decides a case or a view, and that the portfolio
 * manager has not settled yet. It is about one stock or one view. The first
 * message of each session lists the questions that are open, and a question
 * stays open until the portfolio manager closes it. It holds back no case and
 * no order. `findings` is all that is known so far: an update replaces it. The
 * session that opened a question can still change its words (`editText`), and
 * the session that closed it the result and the answer (`canReword`).
 */
export const researchQuestions = pgTable(
  "research_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    symbol: text("symbol").references(() => instruments.symbol),
    /** The name of the view that the question is about. */
    view: text("view"),
    question: text("question").notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    openedIn: uuid("opened_in").references(() => teamSessions.id),
    writtenBy: text("written_by").notNull(),
    findings: text("findings"),
    findingsAt: timestamp("findings_at", { withTimezone: true }),
    findingsIn: uuid("findings_in").references(() => teamSessions.id),
    /** `answered`: facts or a calculation answer it. `does_not_matter`: the decision is the same whatever the answer is. `judged`: no one can know the answer yet, and the portfolio manager judged it. */
    result: text("result", {
      enum: ["answered", "does_not_matter", "judged"],
    }),
    answer: text("answer"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedIn: uuid("closed_in").references(() => teamSessions.id),
  },
  (t) => [
    index("research_questions_symbol_idx").on(t.symbol),
    index("research_questions_view_idx").on(t.view),
    check(
      "research_questions_about_check",
      sql`num_nonnulls(${t.symbol}, ${t.view}) = 1`,
    ),
    check(
      "research_questions_text_check",
      sql`btrim(${t.question}) <> '' and btrim(${t.findings}) <> '' and btrim(${t.answer}) <> ''`,
    ),
    check(
      "research_questions_findings_check",
      sql`(${t.findings} is null) = (${t.findingsAt} is null)`,
    ),
    check(
      "research_questions_closed_check",
      sql`num_nonnulls(${t.result}, ${t.answer}, ${t.closedAt}) in (0, 3)`,
    ),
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
export type ScreenCriteriaVersion = typeof screenCriteria.$inferSelect;
export type ResearchQuestion = typeof researchQuestions.$inferSelect;
export type IdealPortfolio = typeof idealPortfolios.$inferSelect;

export const decisionsSchema = {
  investmentCases,
  investmentViews,
  cashViews,
  screenCriteria,
  researchQuestions,
  idealPortfolios,
};
