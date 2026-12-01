import { and, asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { instruments, universeUpdates } from "../fund-schema.ts";
import { acceptUniverse, type UniverseSubmission } from "./accept-universe.ts";
import { SPDR_HOLDINGS_URL } from "./fetch-spdr-holdings.ts";
import type { MarketProvider } from "./types.ts";
import { UNIVERSE } from "./universe.ts";
import { upsertInstruments } from "./upsert-instruments.ts";

const NOW = new Date("2026-12-01T14:00:00Z");

const provider: MarketProvider = {
  source: "test",
  priceHistory: () => Promise.reject(new Error("not used")),
  profile: (symbol) =>
    symbol === "NEWCO"
      ? Promise.resolve({
          name: "NewCo Holdings Inc.",
          sector: "Industrials",
          industry: "Specialty Industrial Machinery",
        })
      : Promise.reject(new Error("The source did not answer.")),
};

const LEAVING = "AAPL";

function submission(
  holdings: Partial<NonNullable<UniverseSubmission["holdings"]>> = {},
): UniverseSubmission {
  return {
    sourceUrl: SPDR_HOLDINGS_URL,
    holdings: {
      fundName: "State Street® SPDR® S&P 500® ETF Trust",
      fundTicker: "SPY",
      asOf: "2026-11-27",
      members: [
        ...UNIVERSE.filter((entry) => entry.symbol !== LEAVING).map(
          (entry) => ({
            symbol: entry.symbol,
            name: entry.name.toUpperCase(),
            cusip: "000000000",
          }),
        ),
        { symbol: "NEWCO", name: "NEWCO HOLDINGS INC", cusip: "111111111" },
        { symbol: "NEWB", name: "NEWB CORP", cusip: "222222222" },
      ],
      ...holdings,
    },
  };
}

async function activeStocks(db: TestDb): Promise<string[]> {
  return (
    await db
      .select({ symbol: instruments.symbol })
      .from(instruments)
      .where(and(eq(instruments.kind, "stock"), eq(instruments.active, true)))
      .orderBy(asc(instruments.symbol))
  ).map((row) => row.symbol);
}

describe("acceptUniverse", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb();
  });
  afterAll(() => db.close());

  it("refuses a wrong or old file and keeps the list in force", async () => {
    await upsertInstruments(db);
    const before = await activeStocks(db);
    const wrongFund = await acceptUniverse(
      db,
      submission({ fundTicker: "VOO" }),
      { provider, now: NOW },
    );
    const tooFew = await acceptUniverse(
      db,
      submission({ members: submission().holdings?.members.slice(0, 300) }),
      { provider, now: NOW },
    );
    const stale = await acceptUniverse(db, submission({ asOf: "2026-11-20" }), {
      provider,
      now: NOW,
    });
    const failed = await acceptUniverse(
      db,
      { failure: "The download of the holdings file failed with HTTP 503." },
      { provider, now: NOW },
    );
    expect(
      [wrongFund, tooFew, stale, failed].map(({ outcome, asOfInForce }) => ({
        outcome,
        asOfInForce,
      })),
    ).toEqual([
      { outcome: "rejected", asOfInForce: null },
      { outcome: "rejected", asOfInForce: null },
      { outcome: "rejected", asOfInForce: null },
      { outcome: "failed", asOfInForce: null },
    ]);
    expect(await activeStocks(db)).toEqual(before);
    const stored = await db
      .select({
        outcome: universeUpdates.outcome,
        reason: universeUpdates.reason,
      })
      .from(universeUpdates);
    expect(stored).toHaveLength(4);
    expect(stored.every(({ reason }) => reason !== null)).toBe(true);
  });

  it("makes a good list the universe, and the seed does not undo it", async () => {
    const answer = await acceptUniverse(db, submission(), {
      provider,
      now: NOW,
    });
    expect(answer).toEqual({
      outcome: "accepted",
      reason: null,
      asOfInForce: "2026-11-27",
      added: ["NEWB", "NEWCO"],
      removed: [LEAVING],
    });
    const rows = await db
      .select()
      .from(instruments)
      .where(eq(instruments.kind, "stock"));
    const bySymbol = new Map(rows.map((row) => [row.symbol, row]));
    expect(bySymbol.get(LEAVING)?.active).toBe(false);
    expect(bySymbol.get("NEWCO")).toMatchObject({
      name: "NEWCO HOLDINGS INC",
      sector: "Industrials",
      active: true,
    });
    expect(bySymbol.get("NEWB")).toMatchObject({
      sector: null,
      industry: null,
      active: true,
    });
    expect(bySymbol.get("MSFT")?.name).toBe(
      UNIVERSE.find((entry) => entry.symbol === "MSFT")?.name,
    );

    const inForce = await activeStocks(db);
    await upsertInstruments(db);
    expect(await activeStocks(db)).toEqual(inForce);
  });

  it("takes the same date as unchanged and refuses an older one", async () => {
    const inForce = await activeStocks(db);
    const same = await acceptUniverse(db, submission(), { provider, now: NOW });
    const older = await acceptUniverse(db, submission({ asOf: "2026-11-25" }), {
      provider,
      now: NOW,
    });
    expect(same).toMatchObject({ outcome: "unchanged", added: [] });
    expect(older).toMatchObject({
      outcome: "rejected",
      asOfInForce: "2026-11-27",
    });
    expect(await activeStocks(db)).toEqual(inForce);
  });
});
