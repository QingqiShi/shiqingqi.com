import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { upsertRoster } from "../agents/upsert-roster.ts";
import { handleRunnerRequest } from "../runner/handle-runner-request.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { ROSTER, readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import type { TeamSession } from "../types.ts";
import { loadTeamSession } from "../views/load-team-session.ts";

const SECRET = "test-runner-secret";
/** Wednesday 10 June 2026, after the close in New York. */
const EVENING = new Date("2026-06-10T22:00:00Z");
const NEXT_EVENING = new Date("2026-06-11T22:00:00Z");
const provider = fakeMarketProvider({
  closes: {
    ACME: [
      ["2026-06-10", 50],
      ["2026-06-11", 60],
    ],
  },
});

let db: TestDb;
let session: TeamSession;

async function call(tool: string, input: unknown, now = EVENING) {
  const response = await handleRunnerRequest(
    new Request(`http://localhost/api/runner/${tool}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SECRET}`,
        [RUNNER_HEADERS.agent]: "pm",
        [RUNNER_HEADERS.teamSession]: session.id,
        [RUNNER_HEADERS.request]: crypto.randomUUID(),
      },
      body: JSON.stringify(input),
    }),
    tool,
    {
      secret: SECRET,
      db: () => db,
      provider: () => provider,
      language: "en",
      now: () => now,
    },
  );
  const body: unknown = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(200);
  return body;
}

function ownCase(words: string, extra: Record<string, unknown> = {}) {
  return {
    symbol: "ACME",
    conclusion: words,
    marketBelieves: "Growth ends.",
    whyWrong: "It does not.",
    edgeKind: "fact",
    proof: "The next report.",
    proofBy: "2026-09-01",
    wrongIf: [{ condition: "Orders fall.", checkBy: "2026-08-01" }],
    scenarios: {
      downside: { price: 40, by: "2027-06-01" },
      base: { price: 80, by: "2027-06-01" },
      upside: { price: 120, by: "2027-06-01" },
    },
    confidence: 0.7,
    mainRisk: "demand",
    ...extra,
  };
}

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
  await upsertRoster(db, ROSTER, EVENING);
  session = await seed.teamSession(db, "2026-06-10", "open");
});

afterEach(async () => {
  await db.close();
});

it("puts new words in the version that the session wrote that day", async () => {
  await call("write_own_case", ownCase("First words."));
  expect(await call("write_own_case", ownCase("Better words."))).toMatchObject({
    version: 1,
    reworded: true,
    conclusion: "Better words.",
    priceAtWriting: 50,
  });
});

it.each([
  ["confidence", { confidence: 0.8 }],
  ["a date to check", { wrongIf: [{ condition: "Orders fall." }] }],
  ["the main risk", { mainRisk: "rates" }],
])("writes a new version when %s changes", async (_what, change) => {
  await call("write_own_case", ownCase("First words."));
  expect(
    await call("write_own_case", ownCase("First words.", change)),
  ).toMatchObject({ version: 2, reworded: false });
});

it("writes a new version on a later day of the same session, at that day's price", async () => {
  await call("write_own_case", ownCase("First words."));
  expect(
    await call("write_own_case", ownCase("Later words."), NEXT_EVENING),
  ).toMatchObject({ version: 2, reworded: false, priceAtWriting: 60 });
});

it("writes a new version in another session", async () => {
  await call("write_own_case", ownCase("First words."));
  await call("close_team_session", {});
  session = await seed.teamSession(db, "2026-06-10", "open");
  expect(await call("write_own_case", ownCase("Other words."))).toMatchObject({
    version: 2,
    reworded: false,
  });
});

it("keeps the session's last summary when the session closes", async () => {
  await call("write_summary", { text: "First summary." });
  await call("write_summary", { text: "Better summary." });
  const closing = async () =>
    (await loadTeamSession(db, session.id, { provider }))?.closing;
  expect(await closing()).toEqual({ kind: "text", text: "Better summary." });
  await call("close_team_session", {});
  expect(await closing()).toEqual({ kind: "text", text: "Better summary." });
});
