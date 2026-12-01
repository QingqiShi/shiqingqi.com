import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { cashEntries, fills, journalEntries } from "../fund-schema.ts";
import { loadWaitingDividends } from "../ledger/load-waiting-dividends.ts";
import { seed } from "../testing/seed.ts";
import { changeFillToNoFill } from "./change-fill-to-no-fill.ts";
import { editDividend } from "./edit-dividend.ts";
import { editFill } from "./edit-fill.ts";
import { recordDividend } from "./record-dividend.ts";
import { recordFill } from "./record-fill.ts";
import { removeDividend } from "./remove-dividend.ts";

let db: TestDb;
const NOW = new Date("2026-06-15T20:00:00Z");

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
  const meeting = await seed.meeting(db, "2026-06-01");
  const order = await seed.order(db, {
    meetingId: meeting.id,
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
  it("books the owner's dividend once, net of the tax withheld, and stops asking for it", async () => {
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
    expect(await db.select().from(journalEntries)).toContainEqual(
      expect.objectContaining({ kind: "dividend", symbol: "AAPL" }),
    );
    expect(await loadWaitingDividends(db, { asOf: "2026-06-15" })).toEqual([]);
  });
});

describe("editDividend", () => {
  it("changes the amounts and the day in place, and its line counts the shares of a fill changed later", async () => {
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
        .from(journalEntries)
        .where(eq(journalEntries.kind, "dividend"));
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
        note: "10 × $0.25",
      }),
    ]);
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
      expect.objectContaining({ amountUsd: 2.55, note: "8 × $0.25" }),
    ]);
  });
});

describe("removeDividend", () => {
  it("takes the dividend out of the book, and the Desk asks for it again", async () => {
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
        .from(journalEntries)
        .where(eq(journalEntries.kind, "dividend")),
    ).toEqual([]);
    expect(await loadWaitingDividends(db, { asOf: "2026-06-15" })).toEqual([
      expect.objectContaining({ symbol: "AAPL", exDate: "2026-06-10" }),
    ]);
    await expect(
      removeDividend(db, { symbol: "AAPL", exDate: "2026-06-10" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("comes first when the buy that it rests on is changed to not filled", async () => {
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
      changeFillToNoFill(db, { fillId: fill.id, now: NOW }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await db.select().from(fills)).toHaveLength(1);

    await removeDividend(db, { symbol: "AAPL", exDate: "2026-06-10" });
    await changeFillToNoFill(db, { fillId: fill.id, now: NOW });
    expect(await db.select().from(fills)).toEqual([]);
  });
});
