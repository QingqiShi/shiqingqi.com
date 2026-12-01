import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { correctData } from "../corrections/correct-data.ts";
import { cashEntries } from "../fund-schema.ts";
import { FX_SYMBOL } from "../guardrails.ts";
import { seed } from "../testing/seed.ts";
import { bookStartingDeposit } from "./book-starting-deposit.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
});

afterEach(async () => {
  await db.close();
});

describe("bookStartingDeposit", () => {
  it("converts 20,000 GBP once, at the last corrected rate before the date", async () => {
    await expect(bookStartingDeposit(db, "2026-06-03")).rejects.toThrow(
      FX_SYMBOL,
    );

    await seed.closes(db, FX_SYMBOL, [
      ["2026-06-01", 1.25],
      ["2026-06-02", 1.27],
      ["2026-06-03", 1.4],
    ]);
    await correctData(db, {
      kind: "bar",
      symbol: FX_SYMBOL,
      date: "2026-06-02",
      field: "close",
      value: 1.3,
      basis: "The rate of the central bank.",
      author: "risk",
    });
    const deposit = await bookStartingDeposit(db, "2026-06-03");
    expect(deposit).toMatchObject({
      date: "2026-06-03",
      kind: "deposit",
      amountUsd: 26_000,
      gbpAmount: 20_000,
      gbpUsd: 1.3,
    });
    expect(await bookStartingDeposit(db, "2026-06-10")).toEqual(deposit);
    expect(await db.select().from(cashEntries)).toHaveLength(1);
  });
});
