import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { getBars } from "../market/get-bars.ts";
import { seed } from "../testing/seed.ts";
import { correctData, type CorrectDataInput } from "./correct-data.ts";
import { listCorrections } from "./list-corrections.ts";
import { revokeCorrection } from "./revoke-correction.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await seed.instruments(db);
  await seed.closes(db, "AAPL", [["2026-11-20", 200]]);
});

afterEach(async () => {
  await db.close();
});

const closeOf = async () =>
  (await getBars(db, ["AAPL"], { before: "2026-11-21", sessions: 1 }))
    .get("AAPL")
    ?.at(0)?.close;

const correction = (patch: Partial<CorrectDataInput>): CorrectDataInput => ({
  kind: "bar",
  symbol: "AAPL",
  date: "2026-11-20",
  field: "close",
  value: 201,
  basis: "The exchange's official close.",
  author: "analyst-tech",
  ...patch,
});

describe("correctData", () => {
  it("refuses a field the kind lacks, a value of the wrong type and an empty basis", async () => {
    await expect(
      correctData(db, correction({ field: "amount" })),
    ).rejects.toMatchObject({
      code: "unknown_field",
    });
    await expect(
      correctData(db, correction({ value: "201" })),
    ).rejects.toMatchObject({
      code: "invalid_value",
    });
    await expect(
      correctData(db, correction({ basis: "  " })),
    ).rejects.toMatchObject({
      code: "empty_basis",
    });
    expect(await listCorrections(db)).toEqual([]);
  });

  it("stores the raw value, lets the newest win and falls back when it is revoked", async () => {
    const first = await correctData(db, correction({ value: 201 }));
    expect(first.rawValue).toBe(200);
    const second = await correctData(db, correction({ value: 202 }));
    expect(second.rawValue).toBe(200);
    expect(await closeOf()).toBe(202);

    await revokeCorrection(db, second.id, "The first one was right.");
    expect(await closeOf()).toBe(201);
    await expect(
      revokeCorrection(db, second.id, "again"),
    ).rejects.toMatchObject({
      code: "already_revoked",
    });
    expect(
      (await listCorrections(db, { status: "active" })).map((c) => c.id),
    ).toEqual([first.id]);

    await revokeCorrection(db, first.id, "");
    expect(await closeOf()).toBe(200);
  });

  it("adds a bar the source lacks", async () => {
    await correctData(
      db,
      correction({
        date: "2026-11-19",
        value: 198,
        basis: "The source skipped this session.",
      }),
    );
    const bars = (
      await getBars(db, ["AAPL"], { before: "2026-11-21", sessions: 5 })
    ).get("AAPL");
    expect(bars?.map((bar) => [bar.date, bar.close, bar.source])).toEqual([
      ["2026-11-19", 198, null],
      ["2026-11-20", 200, "test"],
    ]);
  });
});
