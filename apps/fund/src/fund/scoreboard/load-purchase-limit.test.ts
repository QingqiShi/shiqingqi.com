import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import type { Confidence } from "../decisions/confidence-levels.ts";
import { investmentCases } from "../decisions/decisions-schema.ts";
import { confirmedSplits, instruments } from "../fund-schema.ts";
import { seed } from "../testing/seed.ts";
import { loadPurchaseLimit } from "./load-purchase-limit.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function writeCase(
  symbol: string,
  version: number,
  upside: { price: number; by: string },
  {
    decision = "own",
    confidence = "high",
    outcome = null,
  }: {
    decision?: "own" | "watch";
    confidence?: Confidence;
    outcome?: "right" | "wrong" | null;
  } = {},
) {
  await db.insert(investmentCases).values({
    symbol,
    version,
    decision,
    writtenBy: "pm",
    marketBelieves: "Orders peaked.",
    bet: "Contracts cover next year.",
    proof: "The next report.",
    proofBy: "2026-09-01",
    wrongIf: [{ condition: "Backlog falls.", checkBy: null }],
    downsidePrice: 1,
    downsideBy: "2026-06-30",
    basePrice: 2,
    baseBy: "2026-06-30",
    upsidePrice: upside.price,
    upsideBy: upside.by,
    confidence,
    mainRisk: "demand",
    priceAtWriting: 50,
    priceDate: "2026-06-01",
    ...(outcome === null
      ? {}
      : { outcome, outcomeNote: "Scored.", outcomeAt: new Date() }),
  });
}

describe("loadPurchaseLimit", () => {
  it("decides each hit from the close on the upside date in the units of the day the case was written, and ignores the portfolio manager's scores", async () => {
    await db.insert(instruments).values([
      { symbol: "ACME", kind: "stock", name: "Acme" },
      { symbol: "GLOBX", kind: "stock", name: "Globex" },
    ]);
    await seed.split(db, {
      symbol: "ACME",
      date: "2026-08-03",
      numerator: 2,
      denominator: 1,
    });
    await seed.closes(db, "ACME", [
      ["2026-09-30", 31],
      ["2026-10-30", 35],
      ["2026-12-09", 36],
    ]);
    await seed.closes(db, "GLOBX", [
      ["2026-11-27", 25],
      ["2026-12-09", 40],
    ]);
    // 31 after the 2-for-1 split is 62 before it: a hit.
    await writeCase("ACME", 1, { price: 60, by: "2026-09-30" });
    // It replaced version 1, and 35 is 70 before the split: a miss.
    await writeCase("ACME", 2, { price: 80, by: "2026-10-30" });
    // The close of the Friday before the Monday upside date is 25: a miss that the PM scored right.
    await writeCase(
      "GLOBX",
      1,
      { price: 30, by: "2026-11-30" },
      { outcome: "right" },
    );
    await writeCase(
      "GLOBX",
      2,
      { price: 30, by: "2026-11-30" },
      {
        confidence: "medium",
      },
    );
    await writeCase(
      "GLOBX",
      3,
      { price: 30, by: "2026-11-30" },
      {
        decision: "watch",
      },
    );
    await writeCase("GLOBX", 4, { price: 30, by: "2027-03-31" });

    expect(await loadPurchaseLimit(db, { today: "2026-12-10" })).toEqual({
      limitPct: 34,
      hitRate: 0.565,
      judged: 3,
      hits: 1,
    });
  });

  it("reads a split that only the user recorded, and counts one that the price data has too only once", async () => {
    await db.insert(instruments).values([
      { symbol: "ACME", kind: "stock", name: "Acme" },
      { symbol: "GLOBX", kind: "stock", name: "Globex" },
    ]);
    const split = { date: "2026-08-03", numerator: 2, denominator: 1 };
    await seed.split(db, { symbol: "ACME", ...split });
    await db.insert(confirmedSplits).values([
      { symbol: "ACME", ...split, cashUsd: 0 },
      { symbol: "GLOBX", ...split, cashUsd: 0 },
    ]);
    await seed.closes(db, "ACME", [["2026-09-30", 31]]);
    await seed.closes(db, "GLOBX", [["2026-09-30", 31]]);
    // Both closes are 62 before the split.
    await writeCase("ACME", 1, { price: 80, by: "2026-09-30" });
    await writeCase("GLOBX", 1, { price: 60, by: "2026-09-30" });

    expect(await loadPurchaseLimit(db, { today: "2026-12-10" })).toMatchObject({
      judged: 2,
      hits: 1,
    });
  });
});
