import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

function createdAt() {
  return timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
}

/** A calendar date as `YYYY-MM-DD`, in the local time of the exchange. */
function day(name: string) {
  return date(name, { mode: "string" });
}

function fetchedAt() {
  return timestamp("fetched_at", { withTimezone: true }).notNull();
}

/**
 * Everything the fund can price: the stocks of the universe, the S&P 500
 * benchmark and the GBPUSD rate of the starting deposit. `symbol` is the
 * Yahoo symbol. The active stocks are the universe in force.
 */
export const instruments = pgTable("instruments", {
  symbol: text("symbol").primaryKey(),
  kind: text("kind", { enum: ["stock", "benchmark", "fx"] }).notNull(),
  name: text("name").notNull(),
  /** A GICS sector name: from the seed, or Yahoo's sector named as in GICS. */
  sector: text("sector"),
  /** The GICS sub-industry from the seed, or Yahoo's industry for a stock added later. */
  industry: text("industry"),
  active: boolean("active").notNull().default(true),
});

/**
 * Each attempt to update the universe from SPY's daily holdings file.
 * `accepted` made the file's list the universe in force; `unchanged` had
 * the as-of date in force; `rejected` failed a check of the platform;
 * `failed` is the runner's report that it could not fetch or read the file.
 * The list in force is the active stocks of `instruments`.
 */
export const universeUpdates = pgTable(
  "universe_updates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull(),
    outcome: text("outcome", {
      enum: ["accepted", "unchanged", "rejected", "failed"],
    }).notNull(),
    /** The holdings date of the file; null when there was no file or no date. */
    asOf: day("as_of"),
    source: text("source"),
    reason: text("reason"),
    memberCount: integer("member_count"),
    added: text("added")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    removed: text("removed")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
  },
  (t) => [index("universe_updates_attempted_at_idx").on(t.attemptedAt)],
);

/**
 * One finished trading session, exactly as the source gave it, in USD. The
 * source restates past prices after a split, so a row is in the share units
 * of its `fetchedAt`. Insert-only.
 */
export const dailyBars = pgTable(
  "daily_bars",
  {
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol, { onDelete: "cascade" }),
    date: day("date").notNull(),
    open: doublePrecision("open").notNull(),
    high: doublePrecision("high").notNull(),
    low: doublePrecision("low").notNull(),
    close: doublePrecision("close").notNull(),
    adjClose: doublePrecision("adj_close").notNull(),
    volume: bigint("volume", { mode: "number" }).notNull(),
    source: text("source").notNull(),
    fetchedAt: fetchedAt(),
  },
  (t) => [primaryKey({ columns: [t.symbol, t.date] })],
);

/** Cash dividends per share, as the source gave them. Insert-only. */
export const dividends = pgTable(
  "dividends",
  {
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol, { onDelete: "cascade" }),
    exDate: day("ex_date").notNull(),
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
 * What the source was asked for, for the prices of one symbol: the bars,
 * dividends and splits of every date from `fetchedFrom` through
 * `fetchedThrough`. A date in that range with no bar had no session there.
 * It only grows.
 */
export const marketCoverage = pgTable("market_coverage", {
  symbol: text("symbol")
    .primaryKey()
    .references(() => instruments.symbol, { onDelete: "cascade" }),
  fetchedFrom: day("fetched_from").notNull(),
  /** The last session that had ended when the source was last asked. */
  fetchedThrough: day("fetched_through").notNull(),
  fetchedAt: fetchedAt(),
});

/**
 * A seat's correction of one raw value. The raw row stays as it is; every
 * reader applies the newest correction of a (kind, symbol, date, field) that
 * is not revoked.
 */
export const dataCorrections = pgTable(
  "data_corrections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind", {
      enum: ["bar", "dividend", "split"],
    }).notNull(),
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol),
    /** The bar date, the ex-date or the split date. */
    date: day("date").notNull(),
    /** Such as `close`. */
    field: text("field").notNull(),
    /** The value a reader saw before the correction; null when the source has no such row. */
    rawValue: jsonb("raw_value"),
    correctedValue: jsonb("corrected_value"),
    basis: text("basis").notNull(),
    author: text("author").notNull(),
    meetingId: uuid("meeting_id").references(() => meetings.id),
    createdAt: createdAt(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokeNote: text("revoke_note"),
  },
  (t) => [
    index("data_corrections_target_idx").on(t.kind, t.symbol, t.date),
    check("data_corrections_basis_check", sql`btrim(${t.basis}) <> ''`),
  ],
);

/**
 * Cash that does not come from a trade: the starting deposit, dividends and
 * the cash paid for a fractional share after a split or a spin-off. Trade
 * cash comes from `fills`. Amounts are signed USD. A dividend, split cash or
 * spin-off cash is in only when the owner records it; a dividend after the
 * US withholding tax: `amountUsd` is the net.
 */
export const cashEntries = pgTable("cash_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  date: day("date").notNull(),
  kind: text("kind", {
    enum: ["deposit", "dividend", "split_cash", "spin_off_cash"],
  }).notNull(),
  amountUsd: doublePrecision("amount_usd").notNull(),
  symbol: text("symbol").references(() => instruments.symbol),
  /** Such as `dividend:<symbol>:<exDate>`, so that each is booked only once. */
  dedupeKey: text("dedupe_key").unique(),
  note: text("note"),
  /** For the deposit: the GBP put in and the USD for one GBP used. */
  gbpAmount: doublePrecision("gbp_amount"),
  gbpUsd: doublePrecision("gbp_usd"),
  /** For a dividend: its ex-date and the US tax withheld from the gross, in USD. */
  exDate: day("ex_date"),
  taxWithheldUsd: doublePrecision("tax_withheld_usd"),
  createdAt: createdAt(),
});

/**
 * A split as the owner confirmed it from the broker. The book replays only
 * these splits; the ones in `splits` wait for this confirmation. The ratio
 * is the data's when confirmed. `cashUsd` is what the broker paid for the
 * part of a share left over; above zero, it is also a `split_cash` entry.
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
 * A spin-off as the owner recorded it from the broker: the fund held
 * `parentSymbol` at the open of `date` and got `shares` whole shares of
 * `newSymbol`, and `cashUsd` for the part of a share. The book replays it
 * at the open of `date`. `costShare` is the part of the parent's cost that
 * moves to what the spin-off gave, and `cashCostShare` the part of that cost
 * that belongs to the cash. Both are fixed when the owner records it, from
 * the closes in `newClose` and `parentClose` (null when none was stored).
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
 * Every seat the team has had. The fixed seats (`pm`, `risk`) are what the
 * runner sends at each open; an analyst is a seat that the portfolio
 * manager hired, with an id the platform made. A seat is never deleted:
 * an analyst who was let go keeps the row, with `dismissedAt`.
 */
export const seats = pgTable("seats", {
  id: text("id").primaryKey(),
  role: text("role").notNull(),
  name: text("name").notNull(),
  /** An analyst's brief, as the portfolio manager wrote it; empty for the fixed seats. */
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
 * One session of the team's work (the code keeps the name meeting). A date
 * has any number of them; `date` is the New York date it began on, or the
 * date its start named.
 */
export const meetings = pgTable(
  "meetings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    date: day("date").notNull(),
    status: text("status", {
      enum: ["open", "interrupted", "closed"],
    }).notNull(),
    /** The portfolio manager's minutes file as it stood when the meeting closed; null when it wrote none. */
    minutes: text("minutes"),
    /** What the runner reports; its shape is the runner's. */
    usage: jsonb("usage"),
    openedAt: timestamp("opened_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("meetings_opened_at_idx").on(t.openedAt)],
);

/** The record of a meeting: everything said at it, in order. Append-only. */
export const recordEntries = pgTable(
  "record_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id),
    position: integer("position").notNull(),
    /** The speaker: a seat, or `platform`. */
    seat: text("seat").notNull(),
    /** What the seats put in the record: `said` at the meeting, a `message`, a working `note`, a raised `hand` (`statement` and `reply` in older records); or what the platform writes. */
    kind: text("kind").notNull(),
    /** The seats addressed, in the order named; empty for a note. */
    toSeats: text("to_seats")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** True when the speaker spoke to everyone; `to_seats` then lists them all. */
    toEveryone: boolean("to_everyone").notNull().default(false),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("record_entries_meeting_position_key").on(t.meetingId, t.position),
  ],
);

/** A path in the file store; its content is in `file_versions`. */
export const files = pgTable("files", {
  path: text("path").primaryKey(),
});

/** One version of a file. A delete is a version with `deleted`. */
export const fileVersions = pgTable(
  "file_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    path: text("path")
      .notNull()
      .references(() => files.path),
    version: integer("version").notNull(),
    content: text("content").notNull(),
    deleted: boolean("deleted").notNull().default(false),
    reason: text("reason").notNull(),
    /** A seat or `owner`; null when the runner did not see which seat made the change. */
    author: text("author"),
    /** With no author: the seats of which one made the change, none when the runner cannot narrow it. */
    authorAmong: text("author_among").array(),
    /** The version whose content the owner put back with this one; null for any other version. */
    restoredFrom: integer("restored_from"),
    /** The meeting at whose open the team was told of this version of the owner. */
    toldInMeetingId: uuid("told_in_meeting_id").references(() => meetings.id),
    meetingId: uuid("meeting_id").references(() => meetings.id),
    createdAt: createdAt(),
  },
  (t) => [unique("file_versions_path_version_key").on(t.path, t.version)],
);

export const reminders = pgTable(
  "reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The seat that is reminded. */
    seat: text("seat").notNull(),
    dueOn: day("due_on").notNull(),
    body: text("body").notNull(),
    createdBy: text("created_by").notNull(),
    createdInMeetingId: uuid("created_in_meeting_id").references(
      () => meetings.id,
    ),
    /** A pending reminder is due from `due_on` until a seat cancels it. */
    status: text("status", {
      enum: ["pending", "cancelled"],
    }).notNull(),
    closeNote: text("close_note"),
    createdAt: createdAt(),
  },
  (t) => [index("reminders_status_due_idx").on(t.status, t.dueOn)],
);

/**
 * A limit order. Its terms are fixed once proposed. It waits for the risk
 * officer's sign-off, in any session, until it is signed, the PM withdraws
 * it or its last day passes; it goes live (`open`) when the risk officer
 * approves it, and stays open until the owner records what happened, its
 * last day passes or the PM cancels it. An order stored as `open` or
 * `proposed` whose last day has passed reads as `expired`
 * (`status-now.ts`): nothing writes that.
 */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    meetingId: uuid("meeting_id")
      .notNull()
      .references(() => meetings.id),
    symbol: text("symbol")
      .notNull()
      .references(() => instruments.symbol),
    side: text("side", { enum: ["buy", "sell"] }).notNull(),
    quantity: integer("quantity").notNull(),
    /** USD per share. */
    limitPrice: doublePrecision("limit_price").notNull(),
    /** The order's first day: the New York date on which the risk officer approved it; until then, the one on which it was proposed. */
    placedFor: day("placed_for").notNull(),
    /** The last session the order is live in. */
    validUntil: day("valid_until").notNull(),
    unfilledPlan: text("unfilled_plan").notNull(),
    rationale: text("rationale").notNull(),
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
    /**
     * The owner has said what happened in every session up to this date; a
     * start counts the sessions before it that the owner did not answer for
     * as not filled.
     */
    checkedThrough: day("checked_through"),
    /** The session in which the PM cancelled this live order. A fill can be on a session up to the date of the cancel, since the order may still have been working at the broker that day. */
    cancelInMeetingId: uuid("cancel_in_meeting_id").references(
      () => meetings.id,
    ),
    cancelReason: text("cancel_reason"),
    statusNote: text("status_note"),
    createdAt: createdAt(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [
    index("orders_status_idx").on(t.status),
    index("orders_meeting_id_idx").on(t.meetingId),
  ],
);

/**
 * What the owner says traded. Fills, confirmed splits, recorded spin-offs
 * and cash entries are the only source of positions: lots, the 30-day
 * lock, cash and profit are derived.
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
  /** The broker's commission for the fill, in USD, as the owner entered it. */
  fee: doublePrecision("fee").notNull(),
  filledOn: day("filled_on").notNull(),
  createdAt: createdAt(),
});

/** The trade log: each order decision and each thing that happened to an order or a holding. */
export const journalEntries = pgTable(
  "journal_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    meetingId: uuid("meeting_id").references(() => meetings.id, {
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
        "not_filled",
        "expired",
        "split",
        "spin_off",
        "dividend",
        "correction",
      ],
    }).notNull(),
    /** One line. */
    summary: text("summary").notNull(),
    /** The full logic, as markdown. */
    rationale: text("rationale").notNull(),
    orderId: uuid("order_id").references(() => orders.id),
    /**
     * On the line of an owner's entry, the record it states: `fill:<fill id>`,
     * `dividend:<symbol>:<ex-date>`, `split:<symbol>:<date>` or
     * `spin_off:<parent>:<date>:<new symbol>`.
     */
    entryKey: text("entry_key"),
    createdAt: createdAt(),
  },
  (t) => [
    index("journal_entries_symbol_idx").on(t.symbol),
    index("journal_entries_meeting_id_idx").on(t.meetingId),
    index("journal_entries_entry_key_idx").on(t.entryKey),
  ],
);

/**
 * Each runner call that changes something and carried a request id, so
 * that a call the runner sends again after a lost answer gets the same
 * answer and has its effect only once. The call claims the id first; the
 * answer comes when the tool returns. A server error deletes the claim.
 */
export const runnerRequests = pgTable("runner_requests", {
  id: uuid("id").primaryKey(),
  tool: text("tool").notNull(),
  /** Null while the call still runs. */
  status: integer("status"),
  /** The JSON text of the answer as it was sent; null while the call still runs. */
  body: text("body"),
  /** When the call that runs it claimed the id. */
  claimedAt: timestamp("claimed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const fundSchema = {
  instruments,
  dailyBars,
  dividends,
  splits,
  marketCoverage,
  dataCorrections,
  cashEntries,
  confirmedSplits,
  spinOffs,
  seats,
  meetings,
  recordEntries,
  files,
  fileVersions,
  reminders,
  orders,
  fills,
  journalEntries,
  runnerRequests,
  universeUpdates,
};
