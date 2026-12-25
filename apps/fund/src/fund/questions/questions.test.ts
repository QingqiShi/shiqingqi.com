import { afterEach, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { upsertRoster } from "../agents/upsert-roster.ts";
import { handleRunnerRequest } from "../runner/handle-runner-request.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import { loadSessionOpening } from "../team-sessions/load-session-opening.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { ROSTER, readyFund } from "../testing/ready-fund.ts";
import { seed } from "../testing/seed.ts";
import type { TeamSession } from "../types.ts";

const SECRET = "test-runner-secret";
/** Wednesday 10 June 2026, after the close in New York. */
const WEDNESDAY = new Date("2026-06-10T22:00:00Z");
const THURSDAY = new Date("2026-06-11T22:00:00Z");

let db: TestDb;
let clock: Date;
let session: TeamSession;
const provider = fakeMarketProvider({
  closes: {
    ACME: [
      ["2026-06-09", 48],
      ["2026-06-10", 50],
    ],
  },
});

async function call(
  tool: string,
  input: unknown,
  agent: "pm" | "analyst-tech" = "pm",
) {
  const response = await handleRunnerRequest(
    new Request(`http://localhost/api/runner/${tool}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SECRET}`,
        "Content-Type": "application/json",
        [RUNNER_HEADERS.agent]: agent,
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
      now: () => clock,
    },
  );
  const body: unknown = await response.json();
  return { status: response.status, body };
}

const stored = z.object({
  id: z.string(),
  symbol: z.string().nullable(),
  view: z.string().nullable(),
  question: z.string(),
  findings: z.string().nullable(),
  closed: z.object({ result: z.string(), answer: z.string() }).nullable(),
});
const errorCode = (body: unknown) =>
  z.object({ error: z.object({ code: z.string() }) }).parse(body).error.code;

async function open(extra: Record<string, unknown> = {}) {
  const { status, body } = await call("open_question", {
    symbol: "acme",
    question: "[made-up] Who pays for the new boats?",
    ...extra,
  });
  expect(status).toBe(200);
  return stored.parse(body);
}

const openNow = async () =>
  (
    await loadSessionOpening(db, {
      teamSessionId: session.id,
      provider,
      now: clock,
      today: clock.toISOString().slice(0, 10),
    })
  ).openQuestions;

beforeEach(async () => {
  db = await createTestDb();
  await readyFund(db);
  await upsertRoster(db, ROSTER, WEDNESDAY);
  clock = WEDNESDAY;
  session = await seed.teamSession(db, "2026-06-10", "open");
});

afterEach(async () => {
  await db.close();
});

it("lists a question in each session's opening until it is closed, and keeps it after", async () => {
  const { id } = await open();
  clock = THURSDAY;
  session = await seed.teamSession(db, "2026-06-11", "open");

  await call("update_question", { id, findings: "[made-up] Two of three." });
  expect(await openNow()).toEqual([
    {
      id,
      symbol: "ACME",
      view: null,
      question: "[made-up] Who pays for the new boats?",
      openedOn: "2026-06-10",
      findingsOn: "2026-06-11",
    },
  ]);

  await call("close_question", {
    id,
    result: "judged",
    answer: "[made-up] The ports will pay.",
  });
  expect(await openNow()).toEqual([]);
  const { body } = await call("get_questions", { id });
  expect(stored.parse(body)).toMatchObject({
    findings: "[made-up] Two of three.",
    closed: { result: "judged", answer: "[made-up] The ports will pay." },
  });
});

it("takes a question about one known stock or one existing view, and only from the portfolio manager", async () => {
  const question = "[made-up] Who pays?";
  const neither = await call("open_question", { question });
  const both = await call("open_question", {
    question,
    symbol: "ACME",
    view: "ferries",
  });
  const noView = await call("open_question", { question, view: "ferries" });
  const analyst = await call(
    "open_question",
    { question, symbol: "ACME" },
    "analyst-tech",
  );

  expect([neither, both, noView].map(({ body }) => errorCode(body))).toEqual([
    "question_subject",
    "question_subject",
    "no_view",
  ]);
  expect(analyst.status).toBe(403);
  expect(await openNow()).toEqual([]);
});

it("keeps the words of a question and the result of a closed one from later sessions", async () => {
  const { id } = await open();
  const reworded = await call("update_question", {
    id,
    findings: "[made-up] Nothing yet.",
    question: "[made-up] Who pays for the boats?",
  });
  expect(stored.parse(reworded.body).question).toBe(
    "[made-up] Who pays for the boats?",
  );

  clock = THURSDAY;
  session = await seed.teamSession(db, "2026-06-11", "open");
  const changed = await call("update_question", {
    id,
    findings: "[made-up] Nothing yet.",
    question: "[made-up] Another question?",
  });
  expect(errorCode(changed.body)).toBe("question_kept");

  const close = (answer: string) =>
    call("close_question", { id, result: "answered", answer });
  await close("[made-up] The ports.");
  const again = await close("[made-up] The ports pay all of it.");
  expect(stored.parse(again.body).closed?.answer).toBe(
    "[made-up] The ports pay all of it.",
  );
  const found = await call("update_question", { id, findings: "[made-up] x" });
  expect(errorCode(found.body)).toBe("question_closed");

  clock = new Date("2026-06-12T22:00:00Z");
  session = await seed.teamSession(db, "2026-06-12", "open");
  expect(errorCode((await close("[made-up] No one.")).body)).toBe(
    "question_closed",
  );
});
