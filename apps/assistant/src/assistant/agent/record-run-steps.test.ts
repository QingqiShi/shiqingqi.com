import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentRuns } from "#src/assistant/db/schema.ts";
import { scopeTo } from "#src/assistant/db/scope-to.ts";
import {
  createTestDb,
  type TestDb,
} from "#src/assistant/db/testing/create-test-db.ts";
import { insertUser } from "#src/assistant/mail/testing/insert-account.ts";
import { recordRunSteps } from "./record-run-steps.ts";
import type { AgentStepRecord } from "./types.ts";

let db: TestDb;
let userId: string;
let runId: string;

beforeEach(async () => {
  db = await createTestDb();
  userId = await insertUser(db);
  const [run] = await db
    .insert(agentRuns)
    .values({ userId, task: "organise", modelId: "m", startedAt: new Date() })
    .returning({ id: agentRuns.id });
  runId = run.id;
});

afterEach(async () => {
  vi.restoreAllMocks();
  await db.close();
});

function step(text: string): AgentStepRecord {
  return { text, calls: [], results: [], finishReason: "tool-calls" };
}

async function storedTexts() {
  const [run] = await db
    .select({ transcript: agentRuns.transcript })
    .from(agentRuns)
    .where(eq(agentRuns.id, runId));
  return run.transcript.map((stored) => stored.text);
}

function recorder() {
  return recordRunSteps({ db: scopeTo(db, userId).db, userId, runId });
}

describe("recordRunSteps", () => {
  it("stores each step as it ends, in order", async () => {
    const steps = recorder();
    steps.add(step("one"));
    await vi.waitFor(async () => {
      expect(await storedTexts()).toEqual(["one"]);
    });
    steps.add(step("two"));
    steps.add(step("three"));
    await vi.waitFor(async () => {
      expect(await storedTexts()).toEqual(["one", "two", "three"]);
    });
  });

  it("sends a step again after its write failed, without a gap or a step twice", async () => {
    await db.execute(sql`
      create function refuse_first_step() returns trigger as $$
      begin
        if jsonb_array_length(new.transcript) = 1 then
          raise exception 'no first step';
        end if;
        return new;
      end;
      $$ language plpgsql
    `);
    await db.execute(sql`
      create trigger refuse_first_step before update on agent_runs
      for each row execute function refuse_first_step()
    `);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const steps = recorder();

    steps.add(step("Secret reader text"));
    await vi.waitFor(() => {
      expect(logged).toHaveBeenCalledWith(
        "Agent step write failed",
        expect.stringContaining("no first step"),
      );
    });
    expect(await storedTexts()).toEqual([]);
    steps.add(step("two"));
    await vi.waitFor(async () => {
      expect(await storedTexts()).toEqual(["Secret reader text", "two"]);
    });
    expect(JSON.stringify(logged.mock.calls)).not.toContain(
      "Secret reader text",
    );
  });

  it("changes nothing after the run's final update", async () => {
    const scoped = scopeTo(db, userId).db;
    const update = vi.spyOn(scoped, "update");
    const steps = recordRunSteps({ db: scoped, userId, runId });
    steps.add(step("one"));
    await vi.waitFor(async () => {
      expect(await storedTexts()).toEqual(["one"]);
    });
    await db
      .update(agentRuns)
      .set({ status: "done", transcript: [step("one")] })
      .where(and(eq(agentRuns.id, runId), eq(agentRuns.userId, userId)));

    steps.add(step("late"));
    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledTimes(2);
    });
    await steps.settle();

    expect(await storedTexts()).toEqual(["one"]);
  });

  it("adds no step to a row whose steps are not the ones it wrote, so no step is there twice", async () => {
    const scoped = scopeTo(db, userId).db;
    const update = vi.spyOn(scoped, "update");
    const steps = recordRunSteps({ db: scoped, userId, runId });
    steps.add(step("one"));
    await vi.waitFor(async () => {
      expect(await storedTexts()).toEqual(["one"]);
    });
    // As if a write had reached the row and its answer had been lost.
    await db
      .update(agentRuns)
      .set({ transcript: [step("one"), step("two")] })
      .where(eq(agentRuns.id, runId));

    steps.add(step("two"));
    await vi.waitFor(() => {
      expect(update).toHaveBeenCalledTimes(2);
    });
    await steps.settle();

    expect(await storedTexts()).toEqual(["one", "two"]);
  });
});
