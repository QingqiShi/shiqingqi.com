import { afterEach, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { upsertRoster } from "../agents/upsert-roster.ts";
import { investmentCases } from "../decisions/decisions-schema.ts";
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
  return { status: response.status, body };
}

/** Calls a tool that must succeed, and returns its answer. */
async function done(tool: string, input: unknown, now = EVENING) {
  const { status, body } = await call(tool, input, now);
  expect(status, JSON.stringify(body)).toBe(200);
  return body;
}

/** Calls edit_text when it must be refused, and returns the refusal. */
async function refusal(
  path: string,
  [oldText, newText]: [string, string],
  now = EVENING,
) {
  const { body } = await call("edit_text", { path, oldText, newText }, now);
  return z.object({ error: z.looseObject({ code: z.string() }) }).parse(body)
    .error;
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

it("changes one passage of a case and keeps its version, its price and every other field", async () => {
  await done("write_own_case", ownCase("First words."));
  const before = await done("get_cases", { symbol: "ACME" });

  expect(
    await done("edit_text", {
      path: "/stocks/ACME",
      oldText: "Orders fall.",
      newText: "Orders fall by $& a fifth.",
    }),
  ).toEqual({
    edited: "condition of wrongIf item 1",
    pages: ["/stocks/ACME/signals"],
  });

  expect(await done("get_cases", { symbol: "ACME" })).toEqual({
    ...z.looseObject({}).parse(before),
    wrongIf: [
      { condition: "Orders fall by $& a fifth.", checkBy: "2026-08-01" },
    ],
  });
});

it("changes the text that oldText is the whole of, when a longer text also holds it", async () => {
  await done("write_own_case", ownCase("Growth ends. The market sees it."));
  expect(
    await done("edit_text", {
      path: "/stocks/ACME",
      oldText: "Growth ends.",
      newText: "Growth stops.",
    }),
  ).toMatchObject({ edited: "marketBelieves" });
});

it("refuses a passage that is missing or in two places, and gives the stored texts when it is missing", async () => {
  await done("write_own_case", ownCase("Growth lasts."));

  const missing = await refusal("/stocks/ACME", ["Growth stops.", "x"]);
  expect(missing.code).toBe("text_not_found");
  expect(missing.texts).toMatchObject({ conclusion: "Growth lasts." });
  expect((await refusal("/stocks/ACME", ["Growth", "Demand"])).code).toBe(
    "text_not_unique",
  );
  expect(await done("get_cases", { symbol: "ACME" })).toMatchObject({
    conclusion: "Growth lasts.",
    marketBelieves: "Growth ends.",
  });
});

it("holds an edited text to the checks of the tool that wrote it", async () => {
  await done("write_own_case", ownCase("First words."));
  expect(
    (await refusal("/stocks/ACME", ["First words.", "a".repeat(201)])).code,
  ).toBe("conclusion_too_long");
  expect((await refusal("/stocks/ACME", ["Growth ends.", ""])).code).toBe(
    "empty_text",
  );
});

it("keeps the words of a case from a later day, from another session and once it is scored", async () => {
  await done("write_own_case", ownCase("First words."));
  const edit: [string, string] = ["First words.", "Other words."];

  expect((await refusal("/stocks/ACME", edit, NEXT_EVENING)).code).toBe(
    "text_kept",
  );

  const first = session;
  session = await seed.teamSession(db, "2026-06-10", "open");
  expect((await refusal("/stocks/ACME", edit)).code).toBe("text_kept");

  session = first;
  await db
    .update(investmentCases)
    .set({ outcome: "right", outcomeNote: "It grew.", outcomeAt: EVENING });
  expect((await refusal("/stocks/ACME", edit)).code).toBe("text_kept");
});

it("writes a new version for every whole case, also when only its words differ", async () => {
  await done("write_own_case", ownCase("First words."));
  expect(await done("write_own_case", ownCase("Better words."))).toMatchObject({
    version: 2,
    conclusion: "Better words.",
  });
});

it("changes the summary of the open session, which keeps it when it closes", async () => {
  await done("write_summary", { text: "**First** summary." });
  await done("edit_text", {
    path: "/",
    oldText: "**First**",
    newText: "Better",
  });
  const closing = async () =>
    (await loadTeamSession(db, session.id, { provider }))?.closing;
  expect(await closing()).toEqual({ kind: "text", text: "Better summary." });
  await done("close_team_session", {});
  expect(await closing()).toEqual({ kind: "text", text: "Better summary." });
  expect(
    (
      await call("edit_text", {
        path: `/manager/sessions/${session.id}`,
        oldText: "Better",
        newText: "Later",
      })
    ).status,
  ).toBe(409);
});

it("changes the findings of an open question in a later session, but not the question", async () => {
  await done("open_question", {
    symbol: "ACME",
    question: "Who pays?",
    findings: "Two of three buyers.",
  });
  session = await seed.teamSession(db, "2026-06-11", "open");
  const path = "/stocks/ACME/questions";
  await done(
    "edit_text",
    { path, oldText: "Two of three", newText: "All three" },
    NEXT_EVENING,
  );
  expect(await done("get_questions", {}, NEXT_EVENING)).toMatchObject({
    open: [
      {
        question: "Who pays?",
        findings: "All three buyers.",
        findingsAt: NEXT_EVENING.toISOString(),
      },
    ],
  });
  expect(
    (await refusal(path, ["Who pays?", "Who else pays?"], NEXT_EVENING)).code,
  ).toBe("text_not_found");
});
