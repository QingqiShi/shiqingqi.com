import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { formerTeamMark } from "./former-team-mark.ts";

export function createdAt() {
  return timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
}

/** A calendar date as `YYYY-MM-DD`, in the exchange's time zone. */
export function day(name: string) {
  return date(name, { mode: "string" });
}

function fetchedAt() {
  return timestamp("fetched_at", { withTimezone: true }).notNull();
}

/**
 * The S&P 500 benchmark, and each stock that a row of the fund refers to: an
 * order, a fill, a spin-off, a confirmed split, a cash entry, a close
 * correction or a trade log entry. `symbol` is the Yahoo symbol. A stock's
 * row, with the name that the source gives, is added together with the first
 * row that refers to the stock. Reading its prices adds no row. An earlier
 * version fetched the GBPUSD rate as kind `fx`, to convert the starting
 * deposit.
 */
export const instruments = pgTable("instruments", {
  symbol: text("symbol").primaryKey(),
  kind: text("kind", { enum: ["stock", "benchmark", "fx"] }).notNull(),
  name: text("name").notNull(),
  /** A GICS sector name, converted from the source's sector name. */
  sector: text("sector"),
  /** A GICS sub-industry, or the source's industry. */
  industry: text("industry"),
});

/**
 * A cache of closes that values the fund. A row is the close of one trading
 * day, in USD, as traded on its date, for a symbol that the book reads
 * (`storedPriceStarts`). The book reads nothing else of a trading day. After
 * a split, the source restates past prices, so each fetch is converted back
 * to the prices as traded before it is stored (`storePrices`). A final close
 * is the close of a trading day that had already ended when it was read. It
 * is written once and never changed, except today's, which the daily price
 * job may replace (`replacesToday`). A `provisional` close is today's latest
 * price while the regular session is still open (`writeLiveCloses`). Each
 * later write replaces it, until a final close does. `getCloses` skips
 * provisional closes unless the reader asks for them.
 */
export const dailyBars = pgTable(
  "daily_bars",
  {
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol, { onDelete: "cascade" }),
    date: day("date").notNull(),
    close: doublePrecision("close").notNull(),
    provisional: boolean("provisional").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.symbol, t.date] })],
);

/** Cash dividends per share, as the source gave them. Insert-only, except that `payDate` is filled in when the source gives it (`storePayDates`). */
export const dividends = pgTable(
  "dividends",
  {
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol, { onDelete: "cascade" }),
    exDate: day("ex_date").notNull(),
    /** The day the company pays it. Null while the source has not given it. */
    payDate: day("pay_date"),
    amount: doublePrecision("amount").notNull(),
    source: text("source").notNull(),
    fetchedAt: fetchedAt(),
  },
  (t) => [primaryKey({ columns: [t.symbol, t.exDate] })],
);

/** A split of `numerator` new shares for `denominator` old ones. Insert-only. */
export const splits = pgTable(
  "splits",
  {
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol, { onDelete: "cascade" }),
    date: day("date").notNull(),
    numerator: doublePrecision("numerator").notNull(),
    denominator: doublePrecision("denominator").notNull(),
    source: text("source").notNull(),
    fetchedAt: fetchedAt(),
  },
  (t) => [primaryKey({ columns: [t.symbol, t.date] })],
);

/**
 * The date range that the source has been asked for, for the prices of one
 * symbol: the bars, dividends and splits of every date from `fetchedFrom`
 * through `fetchedThrough`. A date in that range with no bar was not a
 * trading day. The range only grows.
 */
export const marketCoverage = pgTable("market_coverage", {
  symbol: text("symbol")
    .primaryKey()
    .references(() => instruments.symbol, { onDelete: "cascade" }),
  fetchedFrom: day("fetched_from").notNull(),
  /** The last trading day that had ended when the source was last asked. */
  fetchedThrough: day("fetched_through").notNull(),
  fetchedAt: fetchedAt(),
});

/**
 * A correction that the user makes to a stored close, of a stock that the
 * fund holds or held, or of the benchmark. It is the user's judgment, so no
 * later fetch can reproduce it. `getCloses` returns it instead of the cached
 * close, whatever the cache holds. The user deletes it once the source has
 * the right close.
 */
export const closeCorrections = pgTable(
  "close_corrections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol),
    date: day("date").notNull(),
    close: doublePrecision("close").notNull(),
    note: text("note").notNull(),
    createdAt: createdAt(),
  },
  (t) => [unique("close_corrections_symbol_date").on(t.symbol, t.date)],
);

/**
 * Cash that does not come from a trade: the starting deposit, dividends, and
 * the cash paid for a fractional share after a split or a spin-off. Cash
 * from trades comes from `fills`. Amounts are signed USD. A dividend, split
 * cash or spin-off cash is entered only when the user records it. A dividend
 * is entered after the US withholding tax, so `amountUsd` is the net amount.
 */
export const cashEntries = pgTable("cash_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  date: day("date").notNull(),
  kind: text("kind", {
    enum: ["deposit", "dividend", "split_cash", "spin_off_cash"],
  }).notNull(),
  amountUsd: doublePrecision("amount_usd").notNull(),
  symbol: text("symbol").references(() => instruments.symbol),
  /** A key such as `dividend:<symbol>:<exDate>`, so that the same entry is booked only once. */
  dedupeKey: text("dedupe_key").unique(),
  note: text("note"),
  /** For the deposit: the GBP that was put in, and the USD per GBP that was used. */
  gbpAmount: doublePrecision("gbp_amount"),
  gbpUsd: doublePrecision("gbp_usd"),
  /** For a dividend: its ex-date and the US tax withheld from the gross, in USD. */
  exDate: day("ex_date"),
  taxWithheldUsd: doublePrecision("tax_withheld_usd"),
  /**
   * For a deposit or a withdrawal (a negative amount): the number of index
   * shares, `amountUsd / benchmarkPrice`, that the benchmark's shadow account
   * (`shadowAccount`, the user's model of 2026-12-05) buys, or sells when
   * negative. The price is the index's price at that moment, which cannot be
   * fetched again. When null, the fund cannot be compared with the benchmark.
   */
  benchmarkShares: numeric("benchmark_shares", { mode: "number" }),
  /** The index price at which the shares were bought, and the moment of that price. */
  benchmarkPrice: doublePrecision("benchmark_price"),
  benchmarkPricedAt: timestamp("benchmark_priced_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/**
 * A split that the user confirmed from the broker. The book replays only
 * these splits. The splits in `splits` are not replayed until the user
 * confirms them. The ratio is the data's ratio at the time of confirmation.
 * `cashUsd` is what the broker paid for the leftover fractional share. When
 * it is above zero, there is also a `split_cash` entry.
 */
export const confirmedSplits = pgTable(
  "confirmed_splits",
  {
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol),
    date: day("date").notNull(),
    numerator: doublePrecision("numerator").notNull(),
    denominator: doublePrecision("denominator").notNull(),
    cashUsd: doublePrecision("cash_usd").notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.symbol, t.date] })],
);

/**
 * A spin-off that the user recorded from the broker. The fund held
 * `parentSymbol` at the open of `date` and received `shares` whole shares of
 * `newSymbol`, plus `cashUsd` for the fractional share. The book replays it
 * at the open of `date`. `costShare` is the part of the parent's cost that
 * moves to the new shares. `cashCostShare` is the part of that moved cost
 * that belongs to the cash. Both are fixed when the user records the
 * spin-off, from the closes in `newClose` and `parentClose` (null when no
 * close was stored).
 */
export const spinOffs = pgTable(
  "spin_offs",
  {
    parentSymbol: text("parent_symbol")
      .notNull()
      .references(() => instruments.symbol),
    date: day("date").notNull(),
    newSymbol: text("new_symbol")
      .notNull()
      .references(() => instruments.symbol),
    shares: integer("shares").notNull(),
    cashUsd: doublePrecision("cash_usd").notNull(),
    costShare: doublePrecision("cost_share").notNull(),
    cashCostShare: doublePrecision("cash_cost_share").notNull(),
    newClose: doublePrecision("new_close"),
    parentClose: doublePrecision("parent_close"),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.parentSymbol, t.date, t.newSymbol] }),
    check(
      "spin_offs_received_check",
      sql`${t.shares} >= 0 and ${t.cashUsd} >= 0 and (${t.shares} > 0 or ${t.cashUsd} > 0)`,
    ),
    check(
      "spin_offs_cost_share_check",
      sql`${t.costShare} >= 0 and ${t.costShare} < 1 and ${t.cashCostShare} >= 0 and ${t.cashCostShare} <= 1`,
    ),
    check(
      "spin_offs_new_symbol_check",
      sql`${t.newSymbol} <> ${t.parentSymbol}`,
    ),
  ],
);

/**
 * Every agent that the team has had. The runner sends the fixed agents
 * (`pm`, `risk`) each time it opens a team session. An analyst is an agent
 * that the portfolio manager hired, with an id that the server made. An
 * agent is never deleted: a dismissed analyst keeps its row, with
 * `dismissedAt` set.
 */
export const agents = pgTable("agents", {
  id: text("id").primaryKey(),
  role: text("role").notNull(),
  name: text("name").notNull(),
  /** An analyst's brief, as the portfolio manager wrote it; empty for the fixed agents. */
  brief: text("brief").notNull().default(""),
  dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * One team session: one unit of the team's work. A date can have any number
 * of team sessions. `date` is the New York date that the team session began
 * on, or the date that its start gave.
 */
export const teamSessions = pgTable(
  "team_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    date: day("date").notNull(),
    status: text("status", {
      enum: ["open", "interrupted", "closed"],
    }).notNull(),
    /** What the investor reads about the session: the summary that the portfolio manager wrote (`writeSummary`), or the former team's minutes; null when there is none. */
    minutes: text("minutes"),
    /** The usage that the runner reports. The runner defines its shape. */
    usage: jsonb("usage"),
    openedAt: timestamp("opened_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    archived: formerTeamMark(),
  },
  (t) => [index("team_sessions_opened_at_idx").on(t.openedAt)],
);

/** The message log of a team session: everything said in it, in order. Append-only. */
export const messageLogEntries = pgTable(
  "message_log_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamSessionId: uuid("team_session_id")
      .notNull()
      .references(() => teamSessions.id),
    position: integer("position").notNull(),
    /** The speaker: an agent, or `server`. */
    agent: text("agent").notNull(),
    /** Either what an agent put in the message log (`said` in the meeting, a `private_message`, a working `note`, or a raised `hand`; older message logs have `statement` and `reply`), or what the server wrote. */
    kind: text("kind").notNull(),
    /** The agents addressed, in the order named; empty for a note. */
    toAgents: text("to_agents")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** True when the speaker spoke to everyone; `to_agents` then lists them all. */
    toEveryone: boolean("to_everyone").notNull().default(false),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("message_log_entries_team_session_position_key").on(
      t.teamSessionId,
      t.position,
    ),
    index("message_log_entries_kind_created_at_idx").on(t.kind, t.createdAt),
  ],
);

/** A path in the file store; its versions are in `file_versions`. */
export const files = pgTable("files", {
  path: text("path").primaryKey(),
});

/**
 * One version of a file. A delete is a version with `deleted` set. The
 * content is not in the database. It is the blob `files/<sha256>.gz` (`put-file-content.ts`).
 */
export const fileVersions = pgTable(
  "file_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    path: text("path")
      .notNull()
      .references(() => files.path),
    version: integer("version").notNull(),
    deleted: boolean("deleted").notNull().default(false),
    reason: text("reason").notNull(),
    /** An agent, or `owner` for the user; null when the runner did not see which agent made the change. */
    author: text("author"),
    /** When there is no author: the agents, one of whom made the change. None are listed when the runner cannot narrow it down. */
    authorAmong: text("author_among").array(),
    /** The version whose content the user restored with this version. Null for any other version. */
    restoredFrom: integer("restored_from"),
    /** The team session whose start told the team of this version, which the user made by restoring an earlier one. */
    toldInTeamSessionId: uuid("told_in_team_session_id").references(
      () => teamSessions.id,
    ),
    teamSessionId: uuid("team_session_id").references(() => teamSessions.id),
    createdAt: createdAt(),
    /** The hex sha256 of the content encoded as UTF-8. It names the blob. Null for a delete. */
    sha256: text("sha256"),
    /** The length of the content in characters; 0 for a delete. */
    size: integer("size").notNull(),
    /** The former team's when the newest version is. A later version starts the path again. */
    archived: formerTeamMark(),
  },
  (t) => [
    unique("file_versions_path_version_key").on(t.path, t.version),
    check(
      "file_versions_content_check",
      sql`${t.deleted} = (${t.sha256} is null)`,
    ),
  ],
);

export const reminders = pgTable(
  "reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The agent to remind. */
    agent: text("agent").notNull(),
    dueOn: day("due_on").notNull(),
    body: text("body").notNull(),
    createdBy: text("created_by").notNull(),
    createdInTeamSessionId: uuid("created_in_team_session_id").references(
      () => teamSessions.id,
    ),
    /** A pending reminder is due from `due_on` until an agent cancels it. */
    status: text("status", {
      enum: ["pending", "cancelled"],
    }).notNull(),
    closeNote: text("close_note"),
    createdAt: createdAt(),
    archived: formerTeamMark(),
  },
  (t) => [index("reminders_status_due_idx").on(t.status, t.dueOn)],
);

/**
 * A limit order. Its terms cannot change after the PM places it. When it
 * passes the server's checks, it is `open` at once and goes to the trading
 * desk. It stays open, also after a part of it has filled, until the
 * user's fills add up to its quantity (`filled`), its last day passes, or
 * the PM cancels it. An order stored as `open` whose last day has passed
 * reads as `expired` (`status-now.ts`); nothing writes that status. An
 * order with no recorded fill did not fill.
 *
 * The former team's orders needed the risk officer's sign-off. Such an
 * order was `proposed` until the risk officer approved or vetoed it, or
 * the PM withdrew it, so old orders may be `proposed`, `withdrawn`,
 * `vetoed` or `dropped`, and carry a sign-off. A `proposed` order whose
 * last day has passed also reads as `expired`.
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamSessionId: uuid("team_session_id")
      .notNull()
      .references(() => teamSessions.id),
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol),
    side: text("side", { enum: ["buy", "sell"] }).notNull(),
    quantity: integer("quantity").notNull(),
    /** USD per share. */
    limitPrice: doublePrecision("limit_price").notNull(),
    /** The order's first day: the New York date when the PM placed it. For an order that needed a sign-off, it is the date of the risk officer's approval, and before an approval, the date of the proposal. */
    placedFor: day("placed_for").notNull(),
    /** The last trading day on which the order is open. */
    validUntil: day("valid_until").notNull(),
    unfilledPlan: text("unfilled_plan").notNull(),
    rationale: text("rationale"),
    status: text("status", {
      enum: [
        "proposed",
        "withdrawn",
        "vetoed",
        "dropped",
        "open",
        "filled",
        "expired",
        "cancelled",
      ],
    }).notNull(),
    signedBy: text("signed_by"),
    signedAt: timestamp("signed_at", { withTimezone: true }),
    signoffVerdict: text("signoff_verdict", { enum: ["approve", "veto"] }),
    signoffNote: text("signoff_note"),
    /** The team session in which the PM cancelled this open order. A fill can be dated on any trading day up to and including the date of the cancel, because the order may still have been open at the broker that day. */
    cancelInTeamSessionId: uuid("cancel_in_team_session_id").references(
      () => teamSessions.id,
    ),
    cancelReason: text("cancel_reason"),
    /** When the user said that the PM's cancel needs nothing more at the broker: they cancelled the order there, or never placed it. From then on the Fund page no longer asks the user to cancel it. */
    cancelHandledAt: timestamp("cancel_handled_at", { withTimezone: true }),
    statusNote: text("status_note"),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    archived: formerTeamMark(),
  },
  (t) => [
    index("orders_status_idx").on(t.status),
    index("orders_team_session_id_idx").on(t.teamSessionId),
  ],
);

/**
 * What the user reports as traded. Fills, confirmed splits, recorded
 * spin-offs and cash entries are the only source of positions. Lots, the
 * 30-day minimum holding period, cash and profit are derived from them.
 */
export const fills = pgTable("fills", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id),
  symbol: text("symbol")
    .notNull()
    .references(() => instruments.symbol),
  side: text("side", { enum: ["buy", "sell"] }).notNull(),
  quantity: integer("quantity").notNull(),
  /** USD per share. */
  price: doublePrecision("price").notNull(),
  /** The broker's commission for the fill, in USD, as the user entered it. */
  fee: doublePrecision("fee").notNull(),
  filledOn: day("filled_on").notNull(),
  createdAt: createdAt(),
});

/** The trade log: each order decision, and each event that happened to an order or a holding. */
export const tradeLogEntries = pgTable(
  "trade_log_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    teamSessionId: uuid("team_session_id").references(() => teamSessions.id, {
      onDelete: "set null",
    }),
    date: day("date").notNull(),
    symbol: text("symbol").references(() => instruments.symbol),
    kind: text("kind", {
      enum: [
        "buy",
        "sell",
        "cancel_order",
        "vetoed",
        "filled",
        "expired",
        "split",
        "spin_off",
        "dividend",
        "correction",
      ],
    }).notNull(),
    /** A one-line summary. */
    summary: text("summary").notNull(),
    /** The full reasoning, as markdown. */
    rationale: text("rationale").notNull(),
    orderId: uuid("order_id").references(() => orders.id),
    /**
     * For a line that a user's entry wrote: the key of the record that the
     * entry states. It is one of `fill:<fill id>`,
     * `dividend:<symbol>:<ex-date>`, `split:<symbol>:<date>`,
     * `spin_off:<parent>:<date>:<new symbol>` or `close:<symbol>:<date>`.
     */
    entryKey: text("entry_key"),
    createdAt: createdAt(),
    archived: formerTeamMark(),
  },
  (t) => [
    index("trade_log_entries_symbol_idx").on(t.symbol),
    index("trade_log_entries_team_session_id_idx").on(t.teamSessionId),
    index("trade_log_entries_entry_key_idx").on(t.entryKey),
  ],
);

/**
 * A note that the user leaves for the team on an order, with or without a
 * fill. Examples are a problem at the broker and a wrong price in the
 * proposal. The agents read it with the order, as a note from the trading
 * desk.
 */
export const orderNotes = pgTable(
  "order_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id),
    body: text("body").notNull(),
    createdAt: createdAt(),
    archived: formerTeamMark(),
  },
  (t) => [
    index("order_notes_order_id_idx").on(t.orderId),
    check("order_notes_body_check", sql`btrim(${t.body}) <> ''`),
  ],
);

export const fundSchema = {
  instruments,
  dailyBars,
  dividends,
  splits,
  marketCoverage,
  closeCorrections,
  cashEntries,
  confirmedSplits,
  spinOffs,
  agents,
  teamSessions,
  messageLogEntries,
  files,
  fileVersions,
  reminders,
  orders,
  fills,
  tradeLogEntries,
  orderNotes,
};
