import { asc } from "drizzle-orm";
import { expect, it } from "vitest";
import { createTestDb } from "#src/db/testing/create-test-db.ts";
import { investmentCases } from "./decisions-schema.ts";

const watchCase = (version: number, confidence: number | null) => {
  const priced = confidence !== null;
  const price = (usd: number) =>
    priced ? `${String(usd)}, '2027-06-01'` : "null, null";
  return `('ACME', ${String(version)}, 'watch', 'pm', '[made-up] Cheap if orders hold.', '[{"condition": "[made-up] Orders hold.", "checkBy": null}]', ${price(40)}, ${price(60)}, ${price(75)}, ${String(confidence)}, 50, '2026-05-01')`;
};

it("turns each confidence written as a number into a level, and leaves a case without one alone", async () => {
  const db = await createTestDb({
    before: {
      through: "0031_bet_in_own_cases",
      seed: async (client) => {
        await client.exec(`
insert into instruments (symbol, kind, name) values ('ACME', 'stock', 'Acme [made-up]');
insert into investment_cases (symbol, version, decision, written_by, watch_reason, waiting_for, downside_price, downside_by, base_price, base_by, upside_price, upside_by, confidence, price_at_writing, price_date) values
  ${[0.35, 0.4, 0.55, 0.6, null].map((confidence, index) => watchCase(index + 1, confidence)).join(",\n  ")};`);
      },
    },
  });
  try {
    const rows = await db
      .select({ confidence: investmentCases.confidence })
      .from(investmentCases)
      .orderBy(asc(investmentCases.version));
    expect(rows.map((row) => row.confidence)).toEqual([
      "low",
      "medium",
      "medium",
      "high",
      null,
    ]);
  } finally {
    await db.close();
  }
});
