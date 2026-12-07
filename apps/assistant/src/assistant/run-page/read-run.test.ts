import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentStepRecord } from "#src/assistant/agent/types.ts";
import { agentRuns } from "#src/assistant/db/schema.ts";
import { scopeTo } from "#src/assistant/db/scope-to.ts";
import {
  createTestDb,
  type TestDb,
} from "#src/assistant/db/testing/create-test-db.ts";
import { insertUser } from "#src/assistant/mail/testing/insert-account.ts";
import { readRun, readRunUpdate } from "./read-run.ts";

const NOW = new Date("2026-12-07T08:00:00Z");

let db: TestDb;
let owner: string;
let stranger: string;

beforeEach(async () => {
  db = await createTestDb();
  owner = await insertUser(db);
  stranger = await insertUser(db);
});

afterEach(async () => {
  await db.close();
});

function step(text: string): AgentStepRecord {
  return { text, calls: [], results: [], finishReason: "tool-calls" };
}

async function insertRun(values: Partial<typeof agentRuns.$inferInsert> = {}) {
  const [run] = await db
    .insert(agentRuns)
    .values({
      userId: owner,
      task: "report",
      modelId: "m",
      startedAt: new Date(NOW.getTime() - 60_000),
      ...values,
    })
    .returning({ id: agentRuns.id });
  return run.id;
}

describe("readRun", () => {
  it("reads a run of the user and no run of another user", async () => {
    const runId = await insertRun({
      transcript: [step("one")],
      prompt: "Tidy the inbox",
    });

    const own = await readRun(scopeTo(db, owner), runId, NOW);
    expect(own).toMatchObject({
      id: runId,
      prompt: "Tidy the inbox",
      steps: [step("one")],
      status: "running",
    });
    expect(await readRun(scopeTo(db, stranger), runId, NOW)).toBeNull();
    expect(
      await readRunUpdate(scopeTo(db, stranger), runId, 0, NOW),
    ).toBeNull();
  });

  it("calls a run that still says running long after its start interrupted, with the steps it kept", async () => {
    const runId = await insertRun({
      startedAt: new Date(NOW.getTime() - 20 * 60_000),
      transcript: [step("one")],
      progress: { inFlight: [], recent: [] },
    });

    expect(await readRun(scopeTo(db, owner), runId, NOW)).toMatchObject({
      status: "interrupted",
      steps: [step("one")],
      progress: null,
    });
  });
});

describe("readRunUpdate", () => {
  it("sends only the steps from the given index on", async () => {
    const runId = await insertRun({
      transcript: [step("one"), step("two"), step("three")],
    });
    const scope = scopeTo(db, owner);

    expect(await readRunUpdate(scope, runId, 1, NOW)).toMatchObject({
      status: "running",
      steps: [step("two"), step("three")],
    });
    expect(await readRunUpdate(scope, runId, 3, NOW)).toMatchObject({
      steps: [],
    });
    expect(await readRunUpdate(scope, runId, 7, NOW)).toMatchObject({
      steps: [],
    });
  });

  it("sends no steps of a run that kept none", async () => {
    const runId = await insertRun({ status: "failed", endedAt: NOW });

    expect(
      await readRunUpdate(scopeTo(db, owner), runId, 0, NOW),
    ).toMatchObject({ status: "failed", steps: [] });
  });
});
