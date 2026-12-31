import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { loadSessionOpening } from "../team-sessions/load-session-opening.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { FIRST_DAY, PM, readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import { inNewYork } from "../testing/set-new-york-clock.ts";
import { trackedRecord } from "./case-record.ts";
import { investmentCases } from "./decisions-schema.ts";
import { loadCaseHistory } from "./load-current-cases.ts";
import { scoreCase } from "./score-case.ts";

const BEFORE = "0024_cancel_handled";
const NOW = inNewYork(FIRST_DAY, "18:00");

/** A watch case and a pass case written when one tool wrote every kind of case with the fields of a case to own; their proof and wrong-if dates have passed by `FIRST_DAY`. Then a case to own, from before such a case named its bet. */
const OLD_CASES = `
insert into instruments (symbol, kind, name) values
  ('ACME', 'stock', 'Acme [made-up]'),
  ('GLOBX', 'stock', 'Globex [made-up]'),
  ('INITECH', 'stock', 'Initech [made-up]');
insert into investment_cases (symbol, version, decision, written_by, market_believes, why_wrong, edge_kind, views, proof, proof_by, wrong_if, downside_price, downside_by, base_price, base_by, upside_price, upside_by, confidence, main_risk, pass_reason, price_at_writing, price_date) values
  ('ACME', 1, 'watch', 'pm', '[made-up] Orders peaked.', '[made-up] Contracts cover next year.', 'fact', '[]', '[made-up] The next report.', '2026-05-15', '[{"condition": "[made-up] Backlog falls.", "checkBy": "2026-05-20"}]', 40, '2027-06-01', 60, '2027-06-01', 75, '2027-06-01', 0.5, 'chip-demand', null, 50, '2026-05-01'),
  ('GLOBX', 1, 'pass', 'pm', '[made-up] Sales will grow.', null, null, '[]', '[made-up] The next report.', '2026-05-15', '[{"condition": "[made-up] Sales fall.", "checkBy": "2026-05-20"}]', 15, '2027-06-01', 20, '2027-06-01', 30, '2027-06-01', 0.4, 'rates', '[made-up] Too dear.', 20, '2026-05-01'),
  ('INITECH', 1, 'own', 'pm', '[made-up] Growth is over.', '[made-up] The market misses the new line.', 'fact', '[]', '[made-up] The next report.', '2027-05-15', '[{"condition": "[made-up] Growth stops.", "checkBy": null}]', 15, '2027-06-01', 20, '2027-06-01', 30, '2027-06-01', 0.4, 'rates', null, 20, '2026-05-01');
`;

describe("the migration that gives each kind of case its own fields", () => {
  let db: TestDb;
  const deps = { provider: fakeMarketProvider(), now: NOW, today: FIRST_DAY };
  beforeAll(async () => {
    db = await createTestDb({
      before: {
        through: BEFORE,
        seed: async (client) => {
          await client.exec(OLD_CASES);
        },
      },
    });
    await readyFund(db);
  });
  afterAll(async () => {
    await db.close();
  });

  it("keeps the watch and pass cases written before it readable, with what they said, and neither scored nor due as a case to own", async () => {
    const [watch] = await loadCaseHistory(db, "ACME", deps);
    const [pass] = await loadCaseHistory(db, "GLOBX", deps);
    expect(trackedRecord(watch)).toMatchObject({
      decision: "watch",
      whyWatch: null,
      waitingFor: null,
      marketBelieves: "[made-up] Orders peaked.",
      whyWrong: "[made-up] Contracts cover next year.",
      proofBy: "2026-05-15",
      scenarios: { base: { price: 60 } },
      confidence: "medium",
      mainRisk: "chip-demand",
    });
    const passRecord = trackedRecord(pass);
    expect(passRecord).toMatchObject({
      decision: "pass",
      passReason: "[made-up] Too dear.",
      lookAgainIf: null,
      marketBelieves: "[made-up] Sales will grow.",
      wrongIf: [{ condition: "[made-up] Sales fall." }],
      mainRisk: "rates",
    });
    expect(passRecord).not.toHaveProperty("whyWrong");

    for (const version of [watch, pass]) {
      await expect(
        scoreCase(db, {
          scorer: PM,
          id: version.row.id,
          outcome: "right",
          note: "[made-up] It held.",
          today: FIRST_DAY,
          now: NOW,
        }),
      ).rejects.toMatchObject({ code: "not_own_case" });
    }

    const session = await seed.teamSession(db, FIRST_DAY, "open");
    const opening = await loadSessionOpening(db, {
      teamSessionId: session.id,
      ...deps,
    });
    expect(opening).toMatchObject({
      proofDue: [],
      wrongIfDue: [],
      waitingForDue: [],
      scoreboard: { judgement: { cases: { overdue: 0 } } },
    });
  });

  it("reads a case to own from before the bet with its old fields, and a new version with its bet alone", async () => {
    await db.insert(investmentCases).values({
      ...(await loadCaseHistory(db, "INITECH", deps))[0].row,
      id: crypto.randomUUID(),
      version: 2,
      bet: "[made-up] Growth returns with the new line.",
      edgeKind: null,
    });
    const [current, earlier] = (await loadCaseHistory(db, "INITECH", deps)).map(
      trackedRecord,
    );
    expect(earlier).toMatchObject({
      whyWrong: "[made-up] The market misses the new line.",
      edgeKind: "fact",
    });
    expect(earlier).not.toHaveProperty("bet");
    expect(current).toMatchObject({
      bet: "[made-up] Growth returns with the new line.",
    });
    expect(current).not.toHaveProperty("whyWrong");
    expect(current).not.toHaveProperty("edgeKind");
  });

  it("refuses a new watch or pass version that mixes the two forms or has neither", async () => {
    const insert = (decision: string, columns: string, values: string) =>
      db.execute(
        sql.raw(
          `insert into investment_cases (symbol, version, decision, written_by, price_at_writing, price_date${columns}) values ('ACME', 2, '${decision}', 'pm', 50, '2026-05-01'${values})`,
        ),
      );
    await expect(insert("watch", "", "")).rejects.toThrow();
    await expect(
      insert(
        "watch",
        ", watch_reason, waiting_for, main_risk",
        `, '[made-up] Cheap if orders hold.', '[{"condition": "[made-up] Orders hold.", "checkBy": null}]', 'chip-demand'`,
      ),
    ).rejects.toThrow();
    await expect(
      insert("pass", ", pass_reason", ", '[made-up] Too dear.'"),
    ).rejects.toThrow();
    await insert(
      "watch",
      ", watch_reason, waiting_for",
      `, '[made-up] Cheap if orders hold.', '[{"condition": "[made-up] Orders hold.", "checkBy": null}]'`,
    );
  });
});
