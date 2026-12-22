import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { cashEntries, fills, tradeLogEntries } from "../fund-schema.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import { seed } from "../testing/seed.ts";
import { editDividend } from "./edit-dividend.ts";
import { editFill } from "./edit-fill.ts";
import { entryKey } from "./entry-key.ts";
import { recordDividend } from "./record-dividend.ts";
import { recordFill } from "./record-fill.ts";
import { removeDividend } from "./remove-dividend.ts";
import { removeFill } from "./remove-fill.ts";

let db: TestDb;
const NOW = new Date("2026-06-15T20:00:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
  const teamSession = await seed.teamSession(db, "2026-06-01");
  const order = await seed.order(db, {
    teamSessionId: teamSession.id,
    symbol: "AAPL",
    side: "buy",
    quantity: 10,
    limitPrice: 190,
    placedFor: "2026-06-01",
    validUntil: "2026-06-01",
  });
  await recordFill(db, {
    orderId: order.id,
    quantity: 10,
    price: 190,
    fee: 1,
    filledOn: "2026-06-01",
    now: NOW,
  });
  await seed.dividend(db, {
    symbol: "AAPL",
    exDate: "2026-06-10",
    amount: 0.25,
  });
});

afterEach(async () => {
  await db.close();
});

describe("recordDividend", () => {
  it("records the user's dividend once, net of the tax withheld, and the home page stops asking for it", async () => {
    expect(await loadWaitingDividends(db, { asOf: "2026-06-15" })).toEqual([
      expect.objectContaining({ gross: 2.5, tax: 0.38, net: 2.12 }),
    ]);
    const record = () =>
      recordDividend(db, {
        symbol: "AAPL",
        exDate: "2026-06-10",
        gross: 2.5,
        tax: 0.38,
        receivedOn: "2026-06-12",
        now: NOW,
      });
    await record();
    await expect(record()).rejects.toMatchObject({ status: 409 });

    expect(await db.select().from(cashEntries)).toEqual([
      expect.objectContaining({
        kind: "dividend",
        date: "2026-06-12",
        exDate: "2026-06-10",
        amountUsd: 2.12,
        taxWithheldUsd: 0.38,
      }),
    ]);
    expect(await db.select().from(tradeLogEntries)).toContainEqual(
      expect.objectContaining({ kind: "dividend", symbol: "AAPL" }),
    );
    expect(await loadWaitingDividends(db, { asOf: "2026-06-15" })).toEqual([]);
  });
  it("records a dividend that the market data lacks or shows with another amount, says so in its trade log entry, and denies a dividend for a day when the fund held no shares", async () => {
    const record = (exDate: string, gross: number) =>
      recordDividend(db, {
        symbol: "AAPL",
        exDate,
        gross,
        tax: 0,
        receivedOn: "2026-06-12",
        language: "en",
        now: NOW,
      });
    await expect(record("2026-06-01", 3)).rejects.toMatchObject({
      status: 409,
    });
    await record("2026-06-11", 3);
    await record("2026-06-10", 2.6);
    const rationaleOf = async (exDate: string) =>
      (
        await db
          .select()
          .from(tradeLogEntries)
          .where(
            eq(tradeLogEntries.entryKey, entryKey.dividend("AAPL", exDate)),
          )
      )[0].rationale;
    expect(await rationaleOf("2026-06-11")).toContain("2026-06-10");
    expect(await rationaleOf("2026-06-10")).toContain("$2.50");
    expect(
      (await db.select().from(cashEntries)).map((entry) => entry.amountUsd),
    ).toEqual(expect.arrayContaining([3, 2.6]));
  });
});

describe("editDividend", () => {
  it("changes the amounts and the received date in place, and its trade log entry counts the shares again after a fill is changed later", async () => {
    await recordDividend(db, {
      symbol: "AAPL",
      exDate: "2026-06-10",
      gross: 2.5,
      tax: 0.38,
      receivedOn: "2026-06-12",
      now: NOW,
    });
    const dividendLine = async () =>
      db
        .select()
        .from(tradeLogEntries)
        .where(eq(tradeLogEntries.kind, "dividend"));
    const [line] = await dividendLine();

    await editDividend(db, {
      symbol: "AAPL",
      exDate: "2026-06-10",
      gross: 3,
      tax: 0.45,
      receivedOn: "2026-06-11",
      now: NOW,
    });

    expect(await db.select().from(cashEntries)).toEqual([
      expect.objectContaining({
        date: "2026-06-11",
        amountUsd: 2.55,
        taxWithheldUsd: 0.45,
      }),
    ]);
    const noteNow = async () => (await db.select().from(cashEntries))[0].note;
    expect(await noteNow()).toMatch(/\b10\b/);
    expect(await noteNow()).toContain("0.30");
    const [edited] = await dividendLine();
    expect(edited).toMatchObject({ id: line.id, date: "2026-06-11" });
    expect(edited.summary).toContain("$3.00");

    const [fill] = await db.select().from(fills);
    await editFill(db, {
      fillId: fill.id,
      quantity: 8,
      price: 190,
      fee: 1,
      filledOn: "2026-06-01",
      now: NOW,
    });
    const [after] = await dividendLine();
    expect(after.summary).toBe(edited.summary);
    expect(after.rationale).toContain("8");
    expect(await db.select().from(cashEntries)).toEqual([
      expect.objectContaining({ amountUsd: 2.55 }),
    ]);
    expect(await noteNow()).toMatch(/\b8\b/);
    expect(await noteNow()).toContain("0.375");
  });
});

describe("removeDividend", () => {
  it("removes the dividend from the book, and the home page asks for it again", async () => {
    await recordDividend(db, {
      symbol: "AAPL",
      exDate: "2026-06-10",
      gross: 2.5,
      tax: 0.38,
      receivedOn: "2026-06-12",
      now: NOW,
    });

    await removeDividend(db, { symbol: "AAPL", exDate: "2026-06-10" });

    expect(await db.select().from(cashEntries)).toEqual([]);
    expect(
      await db
        .select()
        .from(tradeLogEntries)
        .where(eq(tradeLogEntries.kind, "dividend")),
    ).toEqual([]);
    expect(await loadWaitingDividends(db, { asOf: "2026-06-15" })).toEqual([
      expect.objectContaining({ symbol: "AAPL", exDate: "2026-06-10" }),
    ]);
    await expect(
      removeDividend(db, { symbol: "AAPL", exDate: "2026-06-10" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("denies removing the buy fill that a recorded dividend rests on, until the dividend is removed", async () => {
    await recordDividend(db, {
      symbol: "AAPL",
      exDate: "2026-06-10",
      gross: 2.5,
      tax: 0.38,
      receivedOn: "2026-06-12",
      now: NOW,
    });
    const [fill] = await db.select().from(fills);

    await expect(
      removeFill(db, { fillId: fill.id, now: NOW }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await db.select().from(fills)).toHaveLength(1);

    await removeDividend(db, { symbol: "AAPL", exDate: "2026-06-10" });
    await removeFill(db, { fillId: fill.id, now: NOW });
    expect(await db.select().from(fills)).toEqual([]);
  });
});
