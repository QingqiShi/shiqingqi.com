import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { localBlobStore } from "#src/fund/blobs/local-blob-store.ts";
import type { BlobStore } from "#src/fund/blobs/types.ts";
import { deleteFile } from "#src/fund/files/delete-file.ts";
import { fileHistory } from "#src/fund/files/file-history.ts";
import { readFile } from "#src/fund/files/read-file.ts";
import { USER_AUTHOR } from "#src/fund/files/restore-file-version.ts";
import { writeFile } from "#src/fund/files/write-file.ts";
import { handleRunnerRequest } from "#src/fund/runner/handle-runner-request.ts";
import { FIRST_DAY, readyFund, ROSTER } from "#src/fund/testing/ready-fund.ts";
import { inNewYork } from "#src/fund/testing/set-new-york-clock.ts";
import { pmAgent } from "./roster.ts";
import { readServerFiles } from "./run-team-session.ts";
import type { HostScriptRunner } from "./sandboxed-folder.ts";
import { ServerClient } from "./server-client.ts";
import { SyncedFolders } from "./synced-folders.ts";
import { agentPrivateDir, makeAgentFolders } from "./team-folders.ts";
import { folders, freshTeamEachTest } from "./testing/open-team.ts";

const SECRET = "test-runner-secret";
const THESIS = "thesis.md";
const OWN_NOTES = "notes.md";

/** Runs the folder scripts as the sandbox would, without the sandbox, which tests cannot start. */
const runPython: HostScriptRunner = (team, script, options) => {
  const args = options?.args ?? [];
  const run = spawnSync("python3", ["-I", "-B", "-c", script, ...args], {
    cwd: team.root,
    input: options?.stdin ?? "",
  });
  return Promise.resolve({
    exitCode: run.status,
    timedOut: false,
    stdout: run.stdout,
    stderr: run.stderr.toString("utf8"),
  });
};

let db: TestDb;
let blobDir: string;
let blobs: BlobStore;

freshTeamEachTest();

beforeEach(async () => {
  db = await createTestDb();
  blobDir = await mkdtemp(path.join(tmpdir(), "fund-synced-folders-"));
  blobs = localBlobStore(blobDir);
});

afterEach(async () => {
  await db.close();
  await rm(blobDir, { recursive: true, force: true });
});

function serverClient(): ServerClient {
  return new ServerClient("http://server.test", SECRET, {
    fetch: (input, init) => {
      const request = new Request(input, init);
      return handleRunnerRequest(
        request,
        new URL(request.url).pathname.split("/").at(-1) ?? "",
        {
          secret: SECRET,
          db: () => db,
          provider: () => {
            throw new Error("No tool here reads market data.");
          },
          blobs: () => blobs,
          language: "en",
          now: () => inNewYork(FIRST_DAY),
        },
      );
    },
  });
}

/** Two versions of the thesis that the team wrote, then the investor's delete of it. */
async function deletedByInvestor(): Promise<void> {
  for (const content of ["The first thesis.", "The second thesis."]) {
    await writeFile(db, blobs, {
      path: THESIS,
      content,
      reason: "",
      author: "pm",
    });
  }
  await deleteFile(db, { path: THESIS, reason: "", author: USER_AUTHOR });
}

function inTeamFolder(content: string): void {
  mkdirSync(folders.files, { recursive: true });
  writeFileSync(path.join(folders.files, THESIS), content);
}

/** Opens the folders for a team session as a runner start does, then syncs them at the end of the PM's turn. */
async function openAndSync(): Promise<void> {
  await readyFund(db);
  const server = serverClient();
  const opened = await server.must(
    "open_team_session",
    { roster: ROSTER },
    "pm",
  );
  server.teamSessionId = z
    .object({ teamSession: z.object({ id: z.string() }) })
    .parse(opened).teamSession.id;
  const pm = pmAgent();
  makeAgentFolders(folders, pm.id);
  const synced = new SyncedFolders(folders, server, () => {}, runPython);
  synced.join(pm);
  await synced.open(readServerFiles(server, pm.id));
  await synced.afterTurn(pm.id);
}

describe("SyncedFolders", () => {
  it("removes a folder's copy of a file that the investor deleted, and the sync does not save it again", async () => {
    await deletedByInvestor();
    inTeamFolder("The first thesis.");
    const ownPath = `private/pm/${OWN_NOTES}`;
    await writeFile(db, blobs, {
      path: ownPath,
      content: "Mine.",
      reason: "",
      author: "pm",
    });
    await deleteFile(db, { path: ownPath, reason: "", author: USER_AUTHOR });
    const ownCopy = path.join(agentPrivateDir(folders, "pm"), OWN_NOTES);
    mkdirSync(path.dirname(ownCopy), { recursive: true });
    writeFileSync(ownCopy, "Mine.");

    await openAndSync();

    expect(existsSync(path.join(folders.files, THESIS))).toBe(false);
    expect(existsSync(ownCopy)).toBe(false);
    for (const [file, version] of [
      [THESIS, 3],
      [ownPath, 2],
    ] as const) {
      expect((await fileHistory(db, { path: file })).at(0)).toMatchObject({
        version,
        deleted: true,
      });
    }
  });

  it("keeps a copy that no version had, and saves it as a new version", async () => {
    await deletedByInvestor();
    inTeamFolder("An edit no one saved.");

    await openAndSync();

    expect(readFileSync(path.join(folders.files, THESIS), "utf8")).toBe(
      "An edit no one saved.",
    );
    expect(await readFile(db, blobs, { path: THESIS })).toMatchObject({
      version: 4,
      content: "An edit no one saved.",
    });
  });
});
