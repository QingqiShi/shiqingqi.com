import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { loadCurrentViews, viewRecord } from "./load-current-views.ts";

const OLD_VIEW = `
insert into investment_views (name, version, status, written_by, claim, market_believes, chain, weakest_link, signals, check_on, confidence, counter_case, counter_answer) values
  ('electric-ovens', 1, 'held', 'pm', '[made-up] Bakeries go electric.', '[made-up] Orders stay flat.', '[{"step": "[made-up] Power gets cheaper.", "evidence": "[made-up] A survey.", "kind": "fact"}, {"step": "[made-up] Bakeries buy ovens.", "evidence": "[made-up] Payback times.", "kind": "judgement"}]', '{"step": 2, "why": "[made-up] Ovens last."}', '[{"signal": "[made-up] Orders fall.", "checkBy": "2027-03-31"}]', '2027-12-31', 0.6, '[made-up] Old ovens stay.', '[made-up] Power costs most.');
`;

describe("the migration that gives views a map", () => {
  let db: TestDb;
  beforeAll(async () => {
    db = await createTestDb({
      before: {
        through: "0028_open_questions",
        seed: async (client) => {
          await client.exec(OLD_VIEW);
        },
      },
    });
  });
  afterAll(async () => {
    await db.close();
  });

  it("keeps a view with a straight chain readable, as a map of one line to the conclusion", async () => {
    const [row] = await loadCurrentViews(db);
    expect(viewRecord(row).reasoning).toMatchObject({
      steps: [
        { id: "step-1", step: "[made-up] Power gets cheaper." },
        { id: "step-2", step: "[made-up] Bakeries buy ovens." },
      ],
      links: [
        { from: "step-1", to: "step-2" },
        { from: "step-2", to: "conclusion" },
      ],
      weakest: { step: "step-2", why: "[made-up] Ovens last." },
    });
  });
});
