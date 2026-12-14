import { createHash } from "node:crypto";
import { mkdtemp, readFile as readText, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FUND_MIGRATIONS_FOLDER } from "#src/db/fund-migrations-folder.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { localBlobStore } from "../blobs/local-blob-store.ts";
import type { BlobStore } from "../blobs/types.ts";
import { seed } from "../testing/seed.ts";
import { deleteFile } from "./delete-file.ts";
import { fileHistory } from "./file-history.ts";
import { contentSize } from "./put-file-content.ts";
import { readAllFiles } from "./read-all-files.ts";
import { readFile } from "./read-file.ts";
import { restoreFileVersion, USER_AUTHOR } from "./restore-file-version.ts";
import { tellUserRestores } from "./tell-user-restores.ts";
import { writeFile } from "./write-file.ts";

let db: TestDb;
let dir: string;
let blobs: BlobStore;

beforeEach(async () => {
  db = await createTestDb();
  dir = await mkdtemp(path.join(tmpdir(), "fund-files-"));
  blobs = localBlobStore(dir);
});

afterEach(async () => {
  await db.close();
  await rm(dir, { recursive: true, force: true });
});

const write = (path: string, content: string, reason = "First notes.") =>
  writeFile(db, blobs, { path, content, reason, author: "analyst-tech" });

const hash = (content: string) =>
  createHash("sha256").update(content).digest("hex");

describe("the file store", () => {
  it("keeps every version, denies a write with no change, and deletes with a new version", async () => {
    await write("research/AAPL.md", "v1", "");
    await expect(
      write("research/AAPL.md", "v1", "Again."),
    ).rejects.toMatchObject({
      code: "same_content",
    });
    await write("research/AAPL.md", "v2", "The quarter was weak.");
    await write("thesis.md", "Buy quality.");

    expect(
      (await readFile(db, blobs, { path: "research/AAPL.md" })).content,
    ).toBe("v2");
    expect(
      (await readFile(db, blobs, { path: "research/AAPL.md", version: 1 }))
        .content,
    ).toBe("v1");

    await deleteFile(db, {
      path: "research/AAPL.md",
      reason: "Coverage dropped.",
      author: "pm",
    });
    await expect(
      readFile(db, blobs, { path: "research/AAPL.md" }),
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
    expect(await readAllFiles(db, blobs, null)).toEqual([
      {
        path: "thesis.md",
        version: 1,
        sha256: hash("Buy quality."),
        content: "Buy quality.",
      },
    ]);

    await write("research/AAPL.md", "v1", "Covered again.");
    expect(
      (await readFile(db, blobs, { path: "research/AAPL.md" })).version,
    ).toBe(4);
  });

  it("tells the runner of a file that the user deleted, with the hash of each of its versions, and not of a file that an agent deleted", async () => {
    await write("thesis.md", "First.");
    await write("thesis.md", "Second.");
    await write("research/AAPL.md", "Notes.");
    await deleteFile(db, {
      path: "thesis.md",
      reason: "",
      author: USER_AUTHOR,
    });
    await deleteFile(db, {
      path: "research/AAPL.md",
      reason: "",
      author: "pm",
    });
    const [thesis, ...others] = await readAllFiles(db, blobs, null);
    expect(others).toEqual([]);
    expect(thesis).toMatchObject({
      path: "thesis.md",
      version: 3,
      deleted: true,
    });
    expect(new Set(thesis.staleSha256s)).toEqual(
      new Set([hash("First."), hash("Second.")]),
    );
  });

  it("leaves out the content of each file that the runner's team folder already holds, matched by a hash that the runner computes the same way as the server", async () => {
    const notes = "Résumé: 买入 🚀\r\nline two";
    await write("research/AAPL.md", notes);
    await write("thesis.md", "Buy quality.");
    expect(
      await readAllFiles(db, blobs, null, {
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

  it("leaves out the own folders of the agents that left the team, so that a start does not send them again", async () => {
    await write("thesis.md", "Buy quality.");
    await write("private/pm/notes.md", "Mine.");
    await write("private/risk/notes.md", "Left with the risk officer.");
    expect(
      (await readAllFiles(db, blobs, null, {}, ["pm"])).map((f) => f.path),
    ).toEqual(["private/pm/notes.md", "thesis.md"]);
  });

  it("denies paths that are not relative and / separated", async () => {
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

  it("lets the user restore a file: the user's version stays the newest until the team has taken it, and the team is told of the restore once", async () => {
    const newest = async () => {
      const { version, author, content } = await readFile(db, blobs, {
        path: "playbook.md",
      });
      return [version, author, content];
    };
    await writeFile(db, blobs, {
      path: "playbook.md",
      content: "The user's first version.",
      reason: "",
      author: "owner",
    });
    const edit = (
      content: string,
      teamSessionId: string | null,
      holds?: number,
    ) =>
      writeFile(db, blobs, {
        path: "playbook.md",
        content,
        reason: "",
        author: "pm",
        teamSessionId,
        folder: { holds },
      });
    await edit("The manager's rewrite.", null, 1);
    await expect(
      restoreFileVersion(db, { path: "playbook.md", version: 2 }),
    ).rejects.toMatchObject({ code: "same_content" });
    expect(
      await restoreFileVersion(db, { path: "playbook.md", version: 1 }),
    ).toMatchObject({ version: 3, author: "owner", restoredFrom: 1 });

    // The team is not told yet. Its team folders keep its own version, and a
    // change it makes now goes below the user's.
    expect(await readAllFiles(db, blobs, null)).toEqual([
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
    expect(await newest()).toEqual([4, "owner", "The user's first version."]);

    const monday = await seed.teamSession(db, "2026-06-01");
    expect(await tellUserRestores(db, monday.id)).toEqual([
      { path: "playbook.md", agent: "pm" },
    ]);
    expect(await tellUserRestores(db, monday.id)).toHaveLength(1);
    const told = {
      path: "playbook.md",
      version: 4,
      sha256: hash("The user's first version."),
      content: "The user's first version.",
      staleSha256s: [hash("An edit of the same day.")],
    };
    expect(await readAllFiles(db, blobs, monday.id)).toEqual([told]);
    expect(
      await readAllFiles(db, blobs, monday.id, { "playbook.md": told.sha256 }),
    ).toEqual([told]);
    // Work that a team folder held and the server did not have goes below too.
    expect(await edit("Work that was not saved.", monday.id)).toMatchObject({
      version: 4,
    });
    expect(await newest()).toEqual([5, "owner", "The user's first version."]);
    // Once the folder has taken the user's version, a change from it is the newest.
    expect(await edit("The next rewrite.", monday.id, 5)).toMatchObject({
      version: 6,
    });
    expect(await newest()).toEqual([6, "pm", "The next rewrite."]);

    const tuesday = await seed.teamSession(db, "2026-06-02");
    expect(await tellUserRestores(db, tuesday.id)).toEqual([]);
  });

  it("keeps a version with no author when the runner did not see which agent made the change", async () => {
    const version = await writeFile(db, blobs, {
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

describe("the move of the file contents out of the database", () => {
  it("moves each content that the database held before the move into the blob store, where every version reads it unchanged", async () => {
    const notes = "Résumé: 买入 🚀\r\nline two";
    const moved = await createTestDb({
      before: {
        through: "0007_live_prices",
        seed: async (client) => {
          await client.exec(`
            insert into files (path) values ('research/AAPL.md'), ('thesis.md');
            insert into file_versions (path, version, content, deleted, reason, author) values
              ('research/AAPL.md', 1, '${notes}', false, '', 'analyst-tech'),
              ('research/AAPL.md', 2, '', true, 'Dropped.', 'pm'),
              ('thesis.md', 1, '${notes}', false, '', 'pm');
          `);
        },
      },
      blobs,
    });
    try {
      expect(
        (await readFile(moved, blobs, { path: "research/AAPL.md", version: 1 }))
          .content,
      ).toBe(notes);
      expect(
        (await fileHistory(moved, { path: "research/AAPL.md" })).map(
          ({ version, deleted, size }) => [version, deleted, size],
        ),
      ).toEqual([
        [2, true, 0],
        [1, false, contentSize(notes)],
      ]);
      expect(
        (await readFile(moved, blobs, { path: "thesis.md" })).content,
      ).toBe(notes);
      const parked = await moved.pool.query(
        "select to_regclass('file_contents_to_move') as parked",
      );
      expect(parked.rows).toEqual([{ parked: null }]);
    } finally {
      await moved.close();
    }
  });
});

describe("the migration that deletes the thesis", () => {
  it("adds the investor's delete after the thesis's latest version, once", async () => {
    const migrated = await createTestDb({
      before: {
        through: "0022_pass_without_edge",
        seed: async (client) => {
          await client.exec(`
            insert into files (path) values ('thesis.md');
            insert into file_versions (path, version, reason, author, sha256, size) values
              ('thesis.md', 1, '', 'pm', '${hash("First.")}', 6),
              ('thesis.md', 2, '', 'pm', '${hash("Second.")}', 7);
          `);
        },
      },
    });
    try {
      const sql = await readText(
        path.join(FUND_MIGRATIONS_FOLDER, "0023_order_reasons_from_cases.sql"),
        "utf8",
      );
      for (const statement of sql.split("--> statement-breakpoint")) {
        await migrated.pool.query(statement);
      }
      expect(
        (await fileHistory(migrated, { path: "thesis.md" })).map(
          ({ version, deleted, author, reason, size }) => [
            version,
            deleted,
            author,
            reason,
            size,
          ],
        ),
      ).toEqual([
        [3, true, USER_AUTHOR, "", 0],
        [2, false, "pm", "", 7],
        [1, false, "pm", "", 6],
      ]);
    } finally {
      await migrated.close();
    }
  });
});
