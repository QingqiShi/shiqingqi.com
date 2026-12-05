import { expect, it } from "vitest";
import { createTestDb } from "#src/db/testing/create-test-db.ts";

it("refuses to drop a correction of the team, changing nothing", async () => {
  await expect(
    createTestDb({
      before: {
        through: "0005_store_only_needed",
        seed: async (client) => {
          await client.exec(`
insert into instruments (symbol, kind, name) values ('MSFT', 'stock', 'Microsoft');
insert into data_corrections (kind, symbol, date, field, raw_value, corrected_value, basis, author) values
  ('bar', 'MSFT', '2026-11-27', 'close', '100', '101', 'The exchange''s close.', 'analyst-tech');`);
        },
      },
    }),
  ).rejects.toThrow(/data_corrections/);
});
