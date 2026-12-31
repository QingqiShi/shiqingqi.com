import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { changeProject, inProject } from "#src/projects/in-project.ts";
import { projects } from "#src/projects/projects-schema.ts";
import { currentValues } from "./current-values.ts";
import { saveValues, type ValueChange } from "./save-values.ts";
import { valueHistory } from "./value-history.ts";
import { harnessValues } from "./values-schema.ts";

const AGENT = "trip/assistant";
const KEY = "prompt/role";
const MINE = "00000000-0000-4000-8000-00000000000a";
const THEIRS = "00000000-0000-4000-8000-00000000000b";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(projects).values([{ id: MINE }, { id: THEIRS }]);
});

afterEach(async () => {
  await db.close();
});

function save(
  projectId: string,
  agentId: string,
  changes: readonly ValueChange[],
) {
  return changeProject(db, projectId, (scope) =>
    saveValues(scope, agentId, changes),
  );
}

function current(projectId: string, agentId = AGENT) {
  return inProject(db, projectId, (scope) => currentValues(scope, agentId));
}

async function versions(projectId: string, key: string) {
  const history = await inProject(db, projectId, (scope) =>
    valueHistory(scope, AGENT, key),
  );
  return history.map(({ value }) => value);
}

describe("the values of an agent", () => {
  it("applies the newest value of a key, and only to its own agent", async () => {
    await save(MINE, AGENT, [{ key: KEY, value: "first" }]);
    await save(MINE, AGENT, [
      { key: KEY, value: "second" },
      { key: "model", value: "small" },
    ]);
    await save(MINE, "other", [{ key: KEY, value: "elsewhere" }]);

    expect(await current(MINE)).toEqual({
      [KEY]: "second",
      model: "small",
    });
    expect(await versions(MINE, KEY)).toEqual(["second", "first"]);
  });

  it("adds no version for a change that changes nothing", async () => {
    await save(MINE, AGENT, [{ key: KEY, value: "edit" }]);
    await save(MINE, AGENT, [
      { key: KEY, value: "edit" },
      { key: "model", value: "small" },
    ]);

    expect(await versions(MINE, KEY)).toEqual(["edit"]);
    expect(await versions(MINE, "model")).toEqual(["small"]);
  });

  it("keeps the values of two projects apart, also when their agents have one id", async () => {
    await save(MINE, AGENT, [{ key: KEY, value: "mine" }]);
    await save(THEIRS, AGENT, [{ key: KEY, value: "theirs" }]);

    expect(await current(MINE)).toEqual({ [KEY]: "mine" });
    expect(await versions(MINE, KEY)).toEqual(["mine"]);
    expect(await current(THEIRS)).toEqual({ [KEY]: "theirs" });
  });

  it("lets a query that forgets the project reach no other project", async () => {
    await save(THEIRS, AGENT, [{ key: KEY, value: "theirs" }]);

    expect(
      await inProject(db, MINE, ({ tx }) => tx.select().from(harnessValues)),
    ).toEqual([]);
    await expect(
      inProject(db, MINE, ({ tx }) =>
        tx.insert(harnessValues).values({
          projectId: THEIRS,
          agentId: AGENT,
          key: KEY,
          value: "mine",
        }),
      ),
    ).rejects.toThrow();
    expect(await current(THEIRS)).toEqual({ [KEY]: "theirs" });
  });
});
