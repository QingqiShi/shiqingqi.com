import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { seed } from "../testing/seed.ts";
import { deleteFile } from "./delete-file.ts";
import { fileHistory } from "./file-history.ts";
import { listFiles } from "./list-files.ts";
import { readAllFiles } from "./read-all-files.ts";
import { readFile } from "./read-file.ts";
import { restoreFileVersion } from "./restore-file-version.ts";
import { tellOwnerRestores } from "./tell-owner-restores.ts";
import { writeFile } from "./write-file.ts";

let db: TestDb;

beforeEach(async () => {
  db = await createTestDb();
});

afterEach(async () => {
  await db.close();
});

const write = (path: string, content: string, reason = "First notes.") =>
  writeFile(db, { path, content, reason, author: "analyst-tech" });

const hash = (content: string) =>
  createHash("sha256").update(content).digest("hex");

describe("the file store", () => {
  it("keeps every version, refuses a write with no change, and deletes with a new version", async () => {
    await write("research/AAPL.md", "v1", "");
    await expect(
      write("research/AAPL.md", "v1", "Again."),
    ).rejects.toMatchObject({
      code: "same_content",
    });
    await write("research/AAPL.md", "v2", "The quarter was weak.");
    await write("thesis.md", "Buy quality.");

    expect((await readFile(db, { path: "research/AAPL.md" })).content).toBe(
      "v2",
    );
    expect(
      (await readFile(db, { path: "research/AAPL.md", version: 1 })).content,
    ).toBe("v1");

    await deleteFile(db, {
      path: "research/AAPL.md",
      reason: "Coverage dropped.",
      author: "pm",
    });
    await expect(
      readFile(db, { path: "research/AAPL.md" }),
    ).rejects.toMatchObject({
      code: "file_deleted",
    });
    expect(
      (await fileHistory(db, { path: "research/AAPL.md" })).map((v) => [
        v.version,
        v.deleted,
        v.author,
      ]),
    ).toEqual([
      [3, true, "pm"],
      [2, false, "analyst-tech"],
      [1, false, "analyst-tech"],
    ]);
    expect((await listFiles(db)).map((f) => f.path)).toEqual(["thesis.md"]);
    expect(await listFiles(db, { prefix: "research/" })).toEqual([]);
    expect(await readAllFiles(db, null)).toEqual([
      {
        path: "thesis.md",
        version: 1,
        sha256: hash("Buy quality."),
        content: "Buy quality.",
      },
    ]);

    await write("research/AAPL.md", "v1", "Covered again.");
    expect((await readFile(db, { path: "research/AAPL.md" })).version).toBe(4);
  });

  it("leaves out the content of each file that the runner's folder holds as the platform does, by a hash the runner computes the same way", async () => {
    const notes = "Résumé: 买入 🚀\r\nline two";
    await write("research/AAPL.md", notes);
    await write("thesis.md", "Buy quality.");
    expect(
      await readAllFiles(db, null, {
        "research/AAPL.md": hash(notes),
        "thesis.md": hash("An older thesis."),
      }),
    ).toEqual([
      { path: "research/AAPL.md", version: 1, sha256: hash(notes) },
      {
        path: "thesis.md",
        version: 1,
        sha256: hash("Buy quality."),
        content: "Buy quality.",
      },
    ]);
  });

  it("refuses paths that are not relative and / separated", async () => {
    for (const path of [
      "/etc/passwd",
      "../secrets.md",
      "research/../thesis.md",
      "research//AAPL.md",
      "research/",
      "a\\b.md",
      "",
      "x".repeat(256),
    ]) {
      await expect(write(path, "text")).rejects.toMatchObject({
        status: 400,
        code: "invalid_path",
      });
    }
  });

  it("lets the owner set a file back: the owner's version stays the newest until the team has taken it, and the team is told of it once", async () => {
    const newest = async () => {
      const { version, author, content } = await readFile(db, {
        path: "playbook.md",
      });
      return [version, author, content];
    };
    await writeFile(db, {
      path: "playbook.md",
      content: "The owner's first version.",
      reason: "",
      author: "owner",
    });
    const edit = (content: string, meetingId: string | null, holds?: number) =>
      writeFile(db, {
        path: "playbook.md",
        content,
        reason: "",
        author: "pm",
        meetingId,
        folder: { holds },
      });
    await edit("The manager's rewrite.", null, 1);
    await expect(
      restoreFileVersion(db, { path: "playbook.md", version: 2 }),
    ).rejects.toMatchObject({ code: "same_content" });
    expect(
      await restoreFileVersion(db, { path: "playbook.md", version: 1 }),
    ).toMatchObject({ version: 3, author: "owner", restoredFrom: 1 });

    // The team is not told yet: its folders keep its own version, and a
    // change it makes now goes below the owner's.
    expect(await readAllFiles(db, null)).toEqual([
      {
        path: "playbook.md",
        version: 2,
        sha256: hash("The manager's rewrite."),
        content: "The manager's rewrite.",
      },
    ]);
    expect(await edit("An edit of the same day.", null, 2)).toMatchObject({
      version: 3,
    });
    expect(await newest()).toEqual([4, "owner", "The owner's first version."]);

    const monday = await seed.meeting(db, "2026-06-01");
    expect(await tellOwnerRestores(db, monday.id)).toEqual([
      { path: "playbook.md", seat: "pm" },
    ]);
    expect(await tellOwnerRestores(db, monday.id)).toHaveLength(1);
    const told = {
      path: "playbook.md",
      version: 4,
      sha256: hash("The owner's first version."),
      content: "The owner's first version.",
      staleSha256s: [hash("An edit of the same day.")],
    };
    expect(await readAllFiles(db, monday.id)).toEqual([told]);
    expect(
      await readAllFiles(db, monday.id, { "playbook.md": told.sha256 }),
    ).toEqual([told]);
    // Work that a folder held and the platform did not have goes below too.
    expect(await edit("Work that was not saved.", monday.id)).toMatchObject({
      version: 4,
    });
    expect(await newest()).toEqual([5, "owner", "The owner's first version."]);
    // The folder took the owner's version: a change after that is the newest.
    expect(await edit("The next rewrite.", monday.id, 5)).toMatchObject({
      version: 6,
    });
    expect(await newest()).toEqual([6, "pm", "The next rewrite."]);

    const tuesday = await seed.meeting(db, "2026-06-02");
    expect(await tellOwnerRestores(db, tuesday.id)).toEqual([]);
  });

  it("keeps a version with no author when the runner did not see which seat made the change", async () => {
    const version = await writeFile(db, {
      path: "research/AAPL.md",
      content: "Either of two.",
      reason: "",
      author: null,
      authorAmong: ["analyst-tech", "analyst-health"],
    });
    expect(version).toMatchObject({
      author: null,
      authorAmong: ["analyst-tech", "analyst-health"],
    });
  });
});
