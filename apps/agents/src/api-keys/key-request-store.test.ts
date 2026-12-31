import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { changeProject } from "#src/projects/in-project.ts";
import { projects } from "#src/projects/projects-schema.ts";
import { apiKeyStore } from "./api-key-store.ts";
import { keyRequestStore } from "./key-request-store.ts";

const MINE = "00000000-0000-4000-8000-00000000000a";
const THEIRS = "00000000-0000-4000-8000-00000000000b";
const NOW = new Date("2026-01-01T00:00:00Z");
const A_MONTH_LATER = new Date("2026-02-01T00:00:00Z");

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(projects).values([{ id: MINE }, { id: THEIRS }]);
});

afterEach(async () => {
  await db.close();
});

function approve(projectId: string, id: string, now = NOW) {
  return changeProject(db, projectId, (scope) =>
    keyRequestStore.approve(scope, id, now),
  );
}

describe("a key that a coding agent asked for", () => {
  it("opens nothing until a person approves it, and then only the project of that person", async () => {
    const { id, key } = await keyRequestStore.create(db, "My shop", NOW);
    expect(await apiKeyStore.accessOf(db, key, NOW)).toBeNull();
    expect(await keyRequestStore.idOf(db, key, NOW)).toBe(id);

    expect(await approve(MINE, id)).toBe("approved");

    expect(await apiKeyStore.accessOf(db, key, NOW)).toEqual({
      projectId: MINE,
      app: "My shop",
    });
    expect(await keyRequestStore.idOf(db, key, NOW)).toBeNull();
  });

  it("cannot be approved for a second project", async () => {
    const { id, key } = await keyRequestStore.create(db, "My shop", NOW);
    await approve(MINE, id);

    expect(await approve(THEIRS, id)).toBe("no_such_request");
    expect(await apiKeyStore.accessOf(db, key, NOW)).toEqual({
      projectId: MINE,
      app: "My shop",
    });
  });

  it("cannot be approved after its link expired", async () => {
    const { id, key } = await keyRequestStore.create(db, "My shop", NOW);

    expect(await keyRequestStore.find(db, id, A_MONTH_LATER)).toBeNull();
    expect(await approve(MINE, id, A_MONTH_LATER)).toBe("no_such_request");
    expect(await apiKeyStore.accessOf(db, key, A_MONTH_LATER)).toBeNull();
  });

  it("keeps its link when the project has no room for another key", async () => {
    const { id } = await keyRequestStore.create(db, "My shop", NOW);
    await changeProject(db, MINE, async (scope) => {
      while (!(await apiKeyStore.isFull(scope)))
        await apiKeyStore.create(scope, "My shop");
    });

    expect(await approve(MINE, id)).toBe("too_many_keys");
    expect(await approve(THEIRS, id)).toBe("approved");
  });
});
