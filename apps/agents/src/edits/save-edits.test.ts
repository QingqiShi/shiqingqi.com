import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { currentEdits } from "./current-edits.ts";
import { editHistory } from "./edit-history.ts";
import { saveEdits } from "./save-edits.ts";

const AGENT = "trip/assistant";
const KEY = "prompt/role";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

async function savedValues(key: string) {
  return (await editHistory(db, AGENT, key)).map(({ value }) => value);
}

describe("the user's edits of an agent", () => {
  it("applies the newest value of a key, and only to its own agent", async () => {
    await saveEdits(db, AGENT, [{ key: KEY, value: "first" }]);
    await saveEdits(db, AGENT, [
      { key: KEY, value: "second" },
      { key: "model", value: "small" },
    ]);
    await saveEdits(db, "other", [{ key: KEY, value: "elsewhere" }]);

    expect(await currentEdits(db, AGENT)).toEqual({
      [KEY]: "second",
      model: "small",
    });
    expect(await savedValues(KEY)).toEqual(["second", "first"]);
  });

  it("goes back to the text in the code on a null, not to an older edit", async () => {
    await saveEdits(db, AGENT, [
      { key: KEY, value: "edit" },
      { key: "model", value: "small" },
    ]);
    await saveEdits(db, AGENT, [{ key: KEY, value: null }]);

    expect(await currentEdits(db, AGENT)).toEqual({ model: "small" });
    expect(await savedValues(KEY)).toEqual([null, "edit"]);
  });

  it("adds no version for a change that changes nothing", async () => {
    await saveEdits(db, AGENT, [{ key: KEY, value: null }]);
    expect(await savedValues(KEY)).toEqual([]);

    await saveEdits(db, AGENT, [{ key: KEY, value: "edit" }]);
    await saveEdits(db, AGENT, [
      { key: KEY, value: "edit" },
      { key: "model", value: "small" },
    ]);

    expect(await savedValues(KEY)).toEqual(["edit"]);
    expect(await savedValues("model")).toEqual(["small"]);
  });
});
