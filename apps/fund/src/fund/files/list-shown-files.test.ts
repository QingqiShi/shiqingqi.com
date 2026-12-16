import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { localBlobStore } from "../blobs/local-blob-store.ts";
import type { BlobStore } from "../blobs/types.ts";
import { fileVersions } from "../fund-schema.ts";
import { deleteFile } from "./delete-file.ts";
import { folderLevel } from "./folder-level.ts";
import {
  countListedFiles,
  listFolder,
  listShownFiles,
} from "./list-shown-files.ts";
import { writeFile } from "./write-file.ts";

let db: TestDb;
let dir: string;
let blobs: BlobStore;

beforeEach(async () => {
  db = await createTestDb();
  dir = await mkdtemp(path.join(tmpdir(), "fund-list-shown-files-"));
  blobs = localBlobStore(dir);
});

afterEach(async () => {
  await db.close();
  await rm(dir, { recursive: true, force: true });
});

const write = (filePath: string, content = filePath) =>
  writeFile(db, blobs, { path: filePath, content, reason: "", author: "pm" });

const level = async (folder: string, archived: boolean) => {
  const listing = await listFolder(db, { folder, archived });
  const prefix = folder === "" ? "" : `${folder}/`;
  const fromAll = folderLevel(
    (await listShownFiles(db)).filter(
      (file) => file.archived === archived && file.path.startsWith(prefix),
    ),
    folder,
  );
  expect(fromAll.files).toEqual(listing.files);
  expect(fromAll.folders.map(({ files: _, ...entry }) => entry)).toEqual(
    listing.folders,
  );
  return {
    folders: listing.folders.map(({ path: p, label, count, owner }) => [
      p,
      label,
      count,
      owner,
    ]),
    files: listing.files.map((file) => file.path),
  };
};

it("lists one level of a team's files, folds a folder that only holds a folder, names the agent of an agent's own folder, gives the same level from one folder's query as from all the files, splits the teams by each file's newest version, and counts both teams", async () => {
  await write("notes.md");
  await write("a/b/one.md");
  await write("a/b/c/two.md");
  await write("a/b/d/three.md");
  await write("research/x.md");
  await write("risk-policy.md");
  await db.update(fileVersions).set({ archived: true });
  await write("research/x.md", "rewritten by the current team");
  await write("research/new.md");
  await write("research/gone.md");
  await deleteFile(db, { path: "research/gone.md", reason: "", author: "pm" });
  await write("private/pm/sizes.md");
  await write("private/pm/screens/one.md");

  expect(await level("", true)).toEqual({
    folders: [["a/b", "a/b", 3, null]],
    files: ["notes.md"],
  });
  expect(await level("a/b", true)).toEqual({
    folders: [
      ["a/b/c", "c", 1, null],
      ["a/b/d", "d", 1, null],
    ],
    files: ["a/b/one.md"],
  });
  expect(await level("", false)).toEqual({
    folders: [
      ["private/pm", "private/pm", 2, "pm"],
      ["research", "research", 2, null],
    ],
    files: [],
  });
  expect(await level("private/pm", false)).toEqual({
    folders: [["private/pm/screens", "screens", 1, null]],
    files: ["private/pm/sizes.md"],
  });
  expect(await level("research", false)).toEqual({
    folders: [],
    files: ["research/new.md", "research/x.md"],
  });
  expect(await countListedFiles(db)).toBe(8);
});

it("leaves out the former team's risk policy, which has a page of its own, and lists one that the current team writes", async () => {
  await write("risk-policy.md");
  await db.update(fileVersions).set({ archived: true });
  expect(await listShownFiles(db)).toEqual([]);
  await write("risk-policy.md", "The current team's policy.");
  expect(await listShownFiles(db)).toMatchObject([
    { path: "risk-policy.md", version: 2, archived: false },
  ]);
});
