import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { currentValues } from "./current-values.ts";
import { saveValues } from "./save-values.ts";
import { valueHistory } from "./value-history.ts";

const AGENT = "trip/assistant";
const KEY = "prompt/role";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function versions(key: string) {
  return (await valueHistory(db, AGENT, key)).map(({ value }) => value);
}

describe("the values of an agent", () => {
  it("applies the newest value of a key, and only to its own agent", async () => {
    await saveValues(db, AGENT, [{ key: KEY, value: "first" }]);
    await saveValues(db, AGENT, [
      { key: KEY, value: "second" },
      { key: "model", value: "small" },
    ]);
    await saveValues(db, "other", [{ key: KEY, value: "elsewhere" }]);

    expect(await currentValues(db, AGENT)).toEqual({
      [KEY]: "second",
      model: "small",
    });
    expect(await versions(KEY)).toEqual(["second", "first"]);
  });

  it("adds no version for a change that changes nothing", async () => {
    await saveValues(db, AGENT, [{ key: KEY, value: "edit" }]);
    await saveValues(db, AGENT, [
      { key: KEY, value: "edit" },
      { key: "model", value: "small" },
    ]);

    expect(await versions(KEY)).toEqual(["edit"]);
    expect(await versions("model")).toEqual(["small"]);
  });
});
