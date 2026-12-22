import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { upsertRoster } from "../agents/upsert-roster.ts";
import { investmentCases } from "../decisions/decisions-schema.ts";
import { instruments } from "../fund-schema.ts";
import { handleRunnerRequest } from "../runner/handle-runner-request.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { ROSTER, readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import type { TeamSession } from "../types.ts";
import { loadStockCase } from "../views/load-stock-case.ts";
import { draftRow } from "./draft-row.ts";
import { readDraft } from "./read-draft.ts";

const SECRET = "test-runner-secret";
/** Wednesday 10 June 2026, after the close in New York. */
const NOW = new Date("2026-06-10T22:00:00Z");
const provider = fakeMarketProvider({
  closes: { ACME: [["2026-06-10", 50]] },
});

let db: TestDb;
let session: TeamSession;

async function call(tool: string, input: unknown) {
  const requestId = crypto.randomUUID();
  const response = await handleRunnerRequest(
    new Request(`http://localhost/api/runner/${tool}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SECRET}`,
        [RUNNER_HEADERS.agent]: "pm",
        [RUNNER_HEADERS.teamSession]: session.id,
        [RUNNER_HEADERS.request]: requestId,
      },
      body: JSON.stringify(input),
    }),
    tool,
    {
      secret: SECRET,
      db: () => db,
      provider: () => provider,
      language: "en",
      now: () => NOW,
    },
  );
  const body: unknown = await response.json();
  return { requestId, status: response.status, body };
}

function passCase(conclusion: string, extra: Record<string, unknown> = {}) {
  return {
    symbol: "ACME",
    conclusion,
    passReason: "The price already counts on the growth.",
    lookAgainIf: ["The price falls below 30"],
    ...extra,
  };
}

const pagesSchema = z.object({
  pages: z.array(z.object({ path: z.string() })),
});

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
  await upsertRoster(db, ROSTER, NOW);
  session = await seed.teamSession(db, "2026-06-10", "open");
});

afterEach(async () => {
  await db.close();
});

describe("a draft", () => {
  it("shows on the stock's page as the newest version and saves no case", async () => {
    await call("write_pass_case", passCase("The saved words."));
    const drafted = await call(
      "write_pass_case",
      passCase("The words of the draft.", { draft: true }),
    );
    expect(drafted.status).toBe(200);
    expect(pagesSchema.parse(drafted.body).pages[0].path).toBe(
      `/stocks/ACME?draft=${drafted.requestId}`,
    );

    const draft = draftRow(await readDraft(db, drafted.requestId), "case");
    const deps = { provider, now: NOW };
    const shown = await loadStockCase(db, "ACME", { ...deps, draft });
    expect(shown?.entry).toMatchObject({
      version: 2,
      conclusion: "The words of the draft.",
    });
    const saved = await loadStockCase(db, "ACME", { ...deps, draft: null });
    expect(saved?.entry).toMatchObject({
      version: 1,
      conclusion: "The saved words.",
    });
    expect(await db.$count(investmentCases)).toBe(1);
  });

  it("of a conclusion leaves the case without one", async () => {
    await call("write_pass_case", passCase("Written before conclusions."));
    await db.update(investmentCases).set({ conclusion: null });
    const drafted = await call("write_conclusion", {
      symbol: "ACME",
      conclusion: "The words of the draft.",
      draft: true,
    });
    const draft = draftRow(await readDraft(db, drafted.requestId), "case");
    expect(draft?.conclusion).toBe("The words of the draft.");
    expect(await db.select().from(investmentCases)).toMatchObject([
      { version: 1, conclusion: null },
    ]);
  });

  it("of a stock that the fund has no record of shows the stock's name", async () => {
    const drafted = await call(
      "write_pass_case",
      passCase("The words of the draft.", { draft: true }),
    );
    expect(await db.$count(instruments, eq(instruments.symbol, "ACME"))).toBe(
      1,
    );
    expect(await readDraft(db, drafted.requestId)).not.toBeNull();
  });

  it("is refused where the saved text would be", async () => {
    const refused = await call(
      "write_pass_case",
      passCase("x".repeat(500), { draft: true }),
    );
    expect(refused).toMatchObject({
      status: 400,
      body: { error: { code: "conclusion_too_long" } },
    });
  });

  it("is not found by the request id of a call that saved its text", async () => {
    const saved = await call("write_pass_case", passCase("The saved words."));
    expect(await readDraft(db, saved.requestId)).toBeNull();
  });
});
