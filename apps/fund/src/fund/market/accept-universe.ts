import { runTransaction } from "@tuja/server-db/run-transaction";
import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import type { z } from "zod";
import type { FundDb } from "#src/db/types.ts";
import { instruments, universeUpdates } from "../fund-schema.ts";
import { MARKET_TIME_ZONE } from "../guardrails.ts";
import { formatDay, parseDay } from "../ledger/add-days.ts";
import type { RUNNER_TOOL_INPUTS } from "../runner/runner-tool-inputs.ts";
import { addSessions } from "./add-sessions.ts";
import { exchangeDate } from "./exchange-date.ts";
import { lockUniverse } from "./lock-universe.ts";
import { mapLimited } from "./map-limited.ts";
import { YAHOO_STOCK_SYMBOL } from "./parse-spdr-holdings.ts";
import type { InstrumentProfile, MarketProvider } from "./types.ts";
import { upsertInstruments } from "./upsert-instruments.ts";

export type UniverseSubmission = z.output<
  typeof RUNNER_TOOL_INPUTS.submit_universe.input
>;
type Holdings = NonNullable<UniverseSubmission["holdings"]>;

type Outcome = (typeof universeUpdates.$inferSelect)["outcome"];

export interface UniverseAnswer {
  outcome: Outcome;
  /** Why the list was not taken; null when it was taken or had the as-of date in force. */
  reason: string | null;
  /** The holdings date of the list in force now; null while the fund still uses its starting list. */
  asOfInForce: string | null;
  /** The symbols that entered the universe with this attempt. */
  added: string[];
  /** The symbols that left the universe with this attempt. */
  removed: string[];
}

const MIN_MEMBERS = 495;
const MAX_MEMBERS = 510;
const STALE_AFTER_SESSIONS = 5;
const PROFILE_LOOKUPS_AT_ONCE = 4;

/** The holdings date of the list in force: of the newest accepted update; null before the first. */
export async function universeAsOf(db: FundDb): Promise<string | null> {
  const newest = (
    await db
      .select({ asOf: universeUpdates.asOf })
      .from(universeUpdates)
      .where(eq(universeUpdates.outcome, "accepted"))
      .orderBy(desc(universeUpdates.asOf))
      .limit(1)
  ).at(0);
  return newest?.asOf ?? null;
}

function isDay(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) && formatDay(parseDay(value)) === value
  );
}

function listed(symbols: readonly string[]): string {
  const shown = symbols.slice(0, 10).join(", ");
  return symbols.length > 10
    ? `${shown} and ${String(symbols.length - 10)} more`
    : shown;
}

/** Why the file cannot be the universe, or null when it can. */
function refusalOf(
  holdings: Holdings,
  { asOfInForce, today }: { asOfInForce: string | null; today: string },
): string | null {
  const { fundTicker, fundName, asOf, members } = holdings;
  if (fundTicker !== "SPY") {
    return `The file is of the fund ${fundTicker}, not SPY.`;
  }
  if (!fundName.includes("S&P 500")) {
    return `The fund's name, "${fundName}", does not say S&P 500.`;
  }
  if (!isDay(asOf)) {
    return `The file's holdings date, "${asOf}", is not a date.`;
  }
  if (members.length < MIN_MEMBERS || members.length > MAX_MEMBERS) {
    return `The file lists ${String(members.length)} stocks; the S&P 500 has ${String(MIN_MEMBERS)} to ${String(MAX_MEMBERS)}.`;
  }
  const malformed = members
    .map((member) => member.symbol)
    .filter((symbol) => !YAHOO_STOCK_SYMBOL.test(symbol));
  if (malformed.length > 0) {
    return `The file has symbols that are not stock symbols: ${listed(malformed)}.`;
  }
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const { symbol } of members) {
    if (seen.has(symbol)) duplicates.add(symbol);
    seen.add(symbol);
  }
  if (duplicates.size > 0) {
    return `The file lists these symbols more than once: ${listed([...duplicates])}.`;
  }
  if (asOf > today) {
    return `The file's holdings date, ${asOf}, is after today, ${today}.`;
  }
  if (asOfInForce !== null && asOf < asOfInForce) {
    return `The file's holdings are of ${asOf}, older than the list in force, of ${asOfInForce}.`;
  }
  const oldest = addSessions(today, -STALE_AFTER_SESSIONS);
  if (asOf < oldest) {
    return `The file's holdings are of ${asOf}, more than ${String(STALE_AFTER_SESSIONS)} trading days before today, ${today}.`;
  }
  return null;
}

interface Attempt {
  outcome: Outcome;
  asOf?: string | null;
  source: string | null;
  reason?: string | null;
  memberCount?: number | null;
  added?: string[];
  removed?: string[];
}

async function store(
  db: FundDb,
  attempt: Attempt,
  { now, asOfInForce }: { now: Date; asOfInForce: string | null },
): Promise<UniverseAnswer> {
  await db.insert(universeUpdates).values({ attemptedAt: now, ...attempt });
  return {
    outcome: attempt.outcome,
    reason: attempt.reason ?? null,
    asOfInForce,
    added: attempt.added ?? [],
    removed: attempt.removed ?? [],
  };
}

/**
 * Takes the runner's attempt to update the universe from SPY's daily
 * holdings file, and stores it. A list that passes every check and is
 * newer than the list in force becomes the universe: a stock not in it
 * becomes inactive (the fund may still hold and sell it), and a new stock
 * gets an instrument with the file's name and the sector and industry of
 * the provider's profile, empty when the lookup fails. A list with the
 * as-of date in force changes nothing. A failure or a refusal keeps the
 * list in force.
 */
export async function acceptUniverse(
  db: FundDb,
  submission: UniverseSubmission,
  { provider, now }: { provider: MarketProvider; now: Date },
): Promise<UniverseAnswer> {
  await upsertInstruments(db);
  const source = submission.sourceUrl ?? null;
  const { holdings } = submission;
  if (holdings === undefined) {
    return store(
      db,
      { outcome: "failed", source, reason: submission.failure ?? null },
      { now, asOfInForce: await universeAsOf(db) },
    );
  }
  const memberCount = holdings.members.length;
  const asOf = isDay(holdings.asOf) ? holdings.asOf : null;
  const today = exchangeDate(now, MARKET_TIME_ZONE);
  const precheckedAsOfInForce = await universeAsOf(db);
  const precheck = refusalOf(holdings, {
    asOfInForce: precheckedAsOfInForce,
    today,
  });
  if (precheck !== null || asOf === null || asOf === precheckedAsOfInForce) {
    return store(
      db,
      {
        outcome: precheck === null ? "unchanged" : "rejected",
        asOf,
        source,
        reason: precheck,
        memberCount,
      },
      { now, asOfInForce: precheckedAsOfInForce },
    );
  }

  const symbols = holdings.members.map((member) => member.symbol);
  const known = new Set(
    (
      await db
        .select({ symbol: instruments.symbol })
        .from(instruments)
        .where(inArray(instruments.symbol, symbols))
    ).map((row) => row.symbol),
  );
  const newMembers = holdings.members.filter(
    (member) => !known.has(member.symbol),
  );
  const profiles = await mapLimited(
    newMembers,
    PROFILE_LOOKUPS_AT_ONCE,
    (member): Promise<InstrumentProfile | null> =>
      provider.profile(member.symbol).catch(() => null),
  );

  return runTransaction(db, async (tx) => {
    await lockUniverse(tx);
    const asOfInForce = await universeAsOf(tx);
    const reason = refusalOf(holdings, { asOfInForce, today });
    if (reason !== null || asOf === asOfInForce) {
      return store(
        tx,
        {
          outcome: reason === null ? "unchanged" : "rejected",
          asOf,
          source,
          reason,
          memberCount,
        },
        { now, asOfInForce },
      );
    }
    const before = new Set(
      (
        await tx
          .select({ symbol: instruments.symbol })
          .from(instruments)
          .where(
            and(eq(instruments.kind, "stock"), eq(instruments.active, true)),
          )
      ).map((row) => row.symbol),
    );
    if (newMembers.length > 0) {
      await tx
        .insert(instruments)
        .values(
          newMembers.map((member, index) => ({
            symbol: member.symbol,
            kind: "stock" as const,
            name: member.name || profiles[index]?.name || member.symbol,
            sector: profiles[index]?.sector ?? null,
            industry: profiles[index]?.industry ?? null,
            active: true,
          })),
        )
        .onConflictDoNothing();
    }
    await tx
      .update(instruments)
      .set({ active: true })
      .where(
        and(
          eq(instruments.kind, "stock"),
          inArray(instruments.symbol, symbols),
        ),
      );
    await tx
      .update(instruments)
      .set({ active: false })
      .where(
        and(
          eq(instruments.kind, "stock"),
          notInArray(instruments.symbol, symbols),
        ),
      );
    const inList = new Set(symbols);
    return store(
      tx,
      {
        outcome: "accepted",
        asOf,
        source,
        memberCount,
        added: symbols.filter((symbol) => !before.has(symbol)).sort(),
        removed: [...before].filter((symbol) => !inList.has(symbol)).sort(),
      },
      { now, asOfInForce: asOf },
    );
  });
}
