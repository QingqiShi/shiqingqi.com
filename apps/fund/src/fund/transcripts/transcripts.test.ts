import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { GET } from "#src/app/api/team-sessions/[teamSessionId]/transcript/route.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { localBlobStore } from "../blobs/local-blob-store.ts";
import type { BlobStore } from "../blobs/types.ts";
import { handleRunnerRequest } from "../runner/handle-runner-request.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import type { TranscriptEntry } from "../runner/transcript-entry.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { FIRST_DAY, readyFund, ROSTER } from "../testing/ready-fund.ts";
import { inNewYork } from "../testing/set-new-york-clock.ts";
import { loadTranscript, parseCursor } from "./load-transcript.ts";
import { transcriptChunks } from "./transcript-schema.ts";

const SECRET = "test-runner-secret";
const FIRST = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";
const RISKS = "33333333-3333-4333-8333-333333333333";

let db: TestDb;
let dir: string;
let blobs: BlobStore | null;

beforeEach(async () => {
  db = await createTestDb();
  dir = mkdtempSync(path.join(tmpdir(), "fund-blobs-"));
  blobs = localBlobStore(dir);
});

afterEach(async () => {
  await db.close();
  rmSync(dir, { recursive: true, force: true });
});

async function call(
  tool: string,
  body: unknown,
  { agent = "pm", teamSession }: { agent?: string; teamSession?: string } = {},
) {
  const headers = new Headers({
    Authorization: `Bearer ${SECRET}`,
    "Content-Type": "application/json",
    [RUNNER_HEADERS.agent]: agent,
  });
  if (teamSession) headers.set(RUNNER_HEADERS.teamSession, teamSession);
  const response = await handleRunnerRequest(
    new Request(`http://localhost/api/runner/${tool}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    tool,
    {
      secret: SECRET,
      db: () => db,
      provider: () => fakeMarketProvider(),
      blobs: () => blobs,
      language: "en",
      now: () => inNewYork(FIRST_DAY),
    },
  );
  return { status: response.status, body: (await response.json()) as unknown };
}

async function openSession(): Promise<string> {
  await readyFund(db);
  const opened = await call("open_team_session", { roster: ROSTER });
  return z
    .object({ teamSession: z.object({ id: z.string() }) })
    .parse(opened.body).teamSession.id;
}

function said(line: number, text = `line ${String(line)}`): TranscriptEntry {
  const at = new Date(Date.UTC(2026, 5, 1, 13, 0, line)).toISOString();
  return { line, at, kind: "text", text };
}

function chunk(
  agentSessionId: string,
  fromLine: number,
  toLine: number,
  lines: number[] = [fromLine],
) {
  return {
    v: 2,
    agentSessionId,
    fromLine,
    toLine,
    entries: lines.map((n) => said(n)),
  };
}

async function rowsOf(teamSessionId: string) {
  return db
    .select()
    .from(transcriptChunks)
    .where(eq(transcriptChunks.teamSessionId, teamSessionId));
}

function blobFiles(): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name);
}

/** The store as another reader sees it: its reads wait at `opened` until `release`, and `waiting` resolves once the first one does. */
function heldStore(inner: BlobStore) {
  let release = () => {};
  let reached = () => {};
  const opened = new Promise<void>((resolve) => {
    release = resolve;
  });
  const waiting = new Promise<void>((resolve) => {
    reached = resolve;
  });
  const store: BlobStore = {
    put: (pathname, bytes) => inner.put(pathname, bytes),
    delete: (pathnames) => inner.delete(pathnames),
    get: async (pathname) => {
      reached();
      await opened;
      return inner.get(pathname);
    },
  };
  return { store, waiting, release };
}

function linesOf(page: { entries: TranscriptEntry[] } | null) {
  return page?.entries.map(({ line }) => line);
}

describe("the transcripts", () => {
  it("keeps a part once: a resend, or a part that starts at a line the site already has, changes nothing, and the answer says how far the site has the transcript", async () => {
    const teamSession = await openSession();

    const first = await call("report_transcript", chunk(FIRST, 0, 3, [0, 2]), {
      teamSession,
    });
    const again = await call("report_transcript", chunk(FIRST, 0, 3, [0, 2]), {
      teamSession,
    });
    const inside = await call("report_transcript", chunk(FIRST, 1, 5, [2, 4]), {
      teamSession,
    });
    const next = await call("report_transcript", chunk(FIRST, 3, 6, [4]), {
      teamSession,
    });

    expect(first).toEqual({ status: 200, body: { toLine: 3, kept: true } });
    expect(again).toEqual({ status: 200, body: { toLine: 3, kept: false } });
    expect(inside).toEqual({ status: 200, body: { toLine: 3, kept: false } });
    expect(next).toEqual({ status: 200, body: { toLine: 6, kept: true } });
    expect(await rowsOf(teamSession)).toHaveLength(2);
    expect(blobFiles()).toHaveLength(2);
  });

  it("takes a part only from an agent of the roster, in a session, on a server with a blob store", async () => {
    const teamSession = await openSession();

    expect(
      await call("report_transcript", chunk(FIRST, 0, 1), {
        teamSession,
        agent: "stranger",
      }),
    ).toMatchObject({
      status: 403,
      body: { error: { code: "unknown_agent" } },
    });
    expect(await call("report_transcript", chunk(FIRST, 0, 1))).toMatchObject({
      status: 400,
      body: { error: { code: "no_team_session" } },
    });
    expect(
      await call("report_transcript", chunk("../../etc", 0, 1), {
        teamSession,
      }),
    ).toMatchObject({
      status: 400,
      body: { error: { code: "invalid_input" } },
    });
    blobs = null;
    expect(
      await call("report_transcript", chunk(FIRST, 0, 1), { teamSession }),
    ).toMatchObject({
      status: 503,
      body: { error: { code: "not_configured" } },
    });
  });

  it("reads an agent's entries in order across its agent sessions, from a cursor while the session runs, and joins its parts once it is over", async () => {
    const teamSession = await openSession();
    const store = localBlobStore(dir);
    await call("report_transcript", chunk(FIRST, 0, 2, [0, 1]), {
      teamSession,
    });
    await call("report_transcript", chunk(FIRST, 2, 4, [3]), { teamSession });
    await call("report_transcript", chunk(SECOND, 0, 1, [0]), { teamSession });
    await call("report_transcript", chunk(RISKS, 0, 1, [0]), {
      teamSession,
      agent: "risk",
    });

    const all = await loadTranscript(db, store, {
      teamSessionId: teamSession,
      agent: "pm",
      after: null,
    });
    expect(
      all?.entries.map((entry) => [
        entry.line,
        "text" in entry ? entry.text : null,
      ]),
    ).toEqual([
      [0, "line 0"],
      [1, "line 1"],
      [3, "line 3"],
      [0, "line 0"],
    ]);
    expect(all).toMatchObject({
      more: false,
      open: true,
      cursor: `${SECOND}:1`,
    });

    await call("report_transcript", chunk(SECOND, 1, 3, [2]), { teamSession });
    const newer = await loadTranscript(db, store, {
      teamSessionId: teamSession,
      agent: "pm",
      after: parseCursor(all?.cursor ?? null) ?? null,
    });
    expect(newer?.entries.map(({ line }) => line)).toEqual([2]);
    expect(newer?.cursor).toBe(`${SECOND}:3`);

    await call("interrupt_team_session", { note: "stopped" }, { teamSession });
    const over = await loadTranscript(db, store, {
      teamSessionId: teamSession,
      agent: "pm",
      after: null,
    });
    expect(over?.entries).toEqual([
      ...(all?.entries ?? []),
      ...(newer?.entries ?? []),
    ]);
    expect(over?.open).toBe(false);
    const rows = await rowsOf(teamSession);
    expect(
      rows
        .filter((row) => row.agent === "pm")
        .map((row) => [row.agentSessionId, row.fromLine, row.toLine]),
    ).toEqual(
      expect.arrayContaining([
        [FIRST, 0, 4],
        [SECOND, 0, 3],
      ]),
    );
    expect(rows).toHaveLength(3);
    expect(blobFiles()).toHaveLength(3);
  });

  it("loses no entry when two reads join the same parts at once", async () => {
    const teamSession = await openSession();
    const store = localBlobStore(dir);
    await call("report_transcript", chunk(FIRST, 0, 2, [0, 1]), {
      teamSession,
    });
    await call("report_transcript", chunk(FIRST, 2, 3, [2]), { teamSession });
    await call("report_transcript", chunk(FIRST, 3, 5, [3, 4]), {
      teamSession,
    });
    await call("interrupt_team_session", { note: "stopped" }, { teamSession });
    const query = { teamSessionId: teamSession, agent: "pm", after: null };
    const late = heldStore(store);

    const lateRead = loadTranscript(db, late.store, query);
    await late.waiting;
    const first = await loadTranscript(db, store, query);
    late.release();
    const second = await lateRead;
    const third = await loadTranscript(db, store, query);

    for (const page of [first, second, third]) {
      expect(linesOf(page)).toEqual([0, 1, 2, 3, 4]);
    }
    expect(await rowsOf(teamSession)).toHaveLength(1);
    expect(blobFiles()).toHaveLength(1);
  });

  it("reads the rows again when a join removes the parts that a read was reading", async () => {
    const teamSession = await openSession();
    const store = localBlobStore(dir);
    await call("report_transcript", chunk(FIRST, 0, 2, [0, 1]), {
      teamSession,
    });
    await call("report_transcript", chunk(FIRST, 2, 4, [2, 3]), {
      teamSession,
    });
    const query = { teamSessionId: teamSession, agent: "pm", after: null };
    const late = heldStore(store);

    const lateRead = loadTranscript(db, late.store, query);
    await late.waiting;
    await call("interrupt_team_session", { note: "stopped" }, { teamSession });
    const first = await loadTranscript(db, store, query);
    late.release();
    const second = await lateRead;

    expect(linesOf(first)).toEqual([0, 1, 2, 3]);
    expect(linesOf(second)).toEqual([0, 1, 2, 3]);
    expect(await rowsOf(teamSession)).toHaveLength(1);
  });

  it("is read only by a page of this app with a sign-in session", async () => {
    const url = `https://fund.test/api/team-sessions/${FIRST}/transcript?agent=pm`;
    const ctx = { params: Promise.resolve({ teamSessionId: FIRST }) };
    const elsewhere = await GET(
      new Request(url, { headers: { "Sec-Fetch-Site": "cross-site" } }),
      ctx,
    );
    const signedOut = await GET(
      new Request(url, { headers: { "Sec-Fetch-Site": "same-origin" } }),
      ctx,
    );
    expect(elsewhere.status).toBe(403);
    expect(signedOut.status).toBe(401);
  });
});
