import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { GET } from "#src/app/api/team-sessions/[teamSessionId]/transcript/route.ts";
import { createTestDb, type TestDb } from "#src/db/testing/create-test-db.ts";
import { localBlobStore } from "../blobs/local-blob-store.ts";
import type { BlobStore } from "../blobs/types.ts";
import { handleRunnerRequest } from "../runner/handle-runner-request.ts";
import { RUNNER_HEADERS } from "../runner/runner-headers.ts";
import type { TranscriptEntry } from "../runner/transcript-entry.ts";
import { segmentPathname } from "../streams/segment-name.ts";
import { segmentResponse } from "../streams/segment-response.ts";
import { decodeSegment, listSegments } from "../streams/write-segment.ts";
import { fakeMarketProvider } from "../testing/fake-market-provider.ts";
import { FIRST_DAY, readyFund, ROSTER } from "../testing/ready-fund.ts";
import { inNewYork } from "../testing/set-new-york-clock.ts";
import { convertOldTranscripts } from "./convert-old-transcripts.ts";
import { transcriptFolder, transcriptItems } from "./decode-transcript.ts";
import { loadTranscriptIndex } from "./load-transcript-index.ts";

const SECRET = "test-runner-secret";
const FIRST = "11111111-1111-4111-8111-111111111111";
const SECOND = "22222222-2222-4222-8222-222222222222";

let db: TestDb;
let dir: string;
let blobs: BlobStore | null;
let store: BlobStore;

beforeEach(async () => {
  db = await createTestDb();
  dir = mkdtempSync(path.join(tmpdir(), "fund-blobs-"));
  store = localBlobStore(dir);
  blobs = store;
});

afterEach(async () => {
  await db.close();
  rmSync(dir, { recursive: true, force: true });
});

async function call(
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
    new Request("http://localhost/api/runner/write_transcript_segment", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    "write_transcript_segment",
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
  const response = await handleRunnerRequest(
    new Request("http://localhost/api/runner/open_team_session", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SECRET}`,
        "Content-Type": "application/json",
        [RUNNER_HEADERS.agent]: "pm",
      },
      body: JSON.stringify({ roster: ROSTER }),
    }),
    "open_team_session",
    {
      secret: SECRET,
      db: () => db,
      provider: () => fakeMarketProvider(),
      blobs: () => blobs,
      language: "en",
      now: () => inNewYork(FIRST_DAY),
    },
  );
  return z
    .object({ teamSession: z.object({ id: z.string() }) })
    .parse(await response.json()).teamSession.id;
}

function said(line: number, second = line): TranscriptEntry {
  const at = new Date(Date.UTC(2026, 5, 1, 13, 0, second)).toISOString();
  return { line, at, kind: "text", text: `line ${String(line)}` };
}

function segment(
  agentSessionId: string,
  fromLine: number,
  toLine: number,
  {
    name = null,
    etag = null,
    sealed = false,
    second = 0,
  }: {
    name?: string | null;
    etag?: string | null;
    sealed?: boolean;
    second?: number;
  } = {},
) {
  return {
    v: 3,
    agentSessionId,
    name,
    etag,
    fromLine,
    toLine,
    sealed,
    items: Array.from({ length: toLine - fromLine }, (_, index) =>
      said(fromLine + index, second + fromLine + index),
    ),
  };
}

const written = z.object({
  written: z.literal(true),
  name: z.string(),
  etag: z.string(),
});

/** Every entry of an agent session's stream, segment by segment, as the store has it. */
async function streamOf(teamSession: string, agentSession: string) {
  const folder = transcriptFolder(teamSession, "pm", agentSession);
  const segments = await listSegments(store, folder);
  return Promise.all(
    segments.map(async ({ name }) => {
      const bytes = await store.get(segmentPathname(folder, name));
      const body = decodeSegment(bytes ?? new Uint8Array());
      return {
        sealed: body.sealed,
        lines: transcriptItems(body).map(({ line }) => line),
      };
    }),
  );
}

function blobFiles(): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
}

describe("a transcript stream", () => {
  it("is written once per line, and never over newer content: a late resend or a second start changes nothing and answers what is stored", async () => {
    const teamSession = await openSession();
    const first = written.parse(
      (await call(segment(FIRST, 0, 2), { teamSession })).body,
    );
    const grown = written.parse(
      (
        await call(
          segment(FIRST, 0, 3, { name: first.name, etag: first.etag }),
          { teamSession },
        )
      ).body,
    );
    const late = await call(
      segment(FIRST, 0, 2, { name: first.name, etag: first.etag }),
      { teamSession },
    );
    const again = await call(segment(FIRST, 0, 1), { teamSession });
    const probe = await call(
      { ...segment(FIRST, 0, 0), items: [] },
      { teamSession },
    );

    const tail = {
      name: first.name,
      fromLine: 0,
      toLine: 3,
      sealed: false,
      etag: grown.etag,
    };
    expect(late.body).toEqual({ written: false, tail });
    expect(again.body).toEqual({ written: false, tail });
    expect(probe.body).toEqual({ written: false, tail });
    expect(await streamOf(teamSession, FIRST)).toEqual([
      { sealed: false, lines: [0, 1, 2] },
    ]);
  });

  it("takes a segment only from an agent of the roster, in a session, on a server with a blob store", async () => {
    const teamSession = await openSession();

    expect(
      await call(segment(FIRST, 0, 1), { teamSession, agent: "stranger" }),
    ).toMatchObject({
      status: 403,
      body: { error: { code: "unknown_agent" } },
    });
    expect(await call(segment(FIRST, 0, 1))).toMatchObject({
      status: 400,
      body: { error: { code: "no_team_session" } },
    });
    expect(
      await call(segment("../../etc", 0, 1), { teamSession }),
    ).toMatchObject({
      status: 400,
      body: { error: { code: "invalid_input" } },
    });
    expect(
      await call({ ...segment(FIRST, 0, 1), toLine: 0 }, { teamSession }),
    ).toMatchObject({
      status: 400,
      body: { error: { code: "invalid_input" } },
    });
    blobs = null;
    expect(await call(segment(FIRST, 0, 1), { teamSession })).toMatchObject({
      status: 503,
      body: { error: { code: "not_configured" } },
    });
  });

  it("lists an agent's agent sessions in the order they began, and serves a segment from a line on, with its etag", async () => {
    const teamSession = await openSession();
    await call(segment(SECOND, 0, 1, { second: 30 }), { teamSession });
    const one = written.parse(
      (await call(segment(FIRST, 0, 2, { sealed: true }), { teamSession }))
        .body,
    );
    const two = written.parse(
      (await call(segment(FIRST, 2, 4), { teamSession })).body,
    );

    const index = await loadTranscriptIndex(db, store, {
      teamSessionId: teamSession,
      agent: "pm",
    });
    expect(
      index?.agentSessions.map(({ id, segments }) => [
        id,
        segments.map(({ name }) => name),
      ]),
    ).toEqual([
      [FIRST, [one.name, two.name]],
      [SECOND, [expect.any(String)]],
    ]);
    expect(index?.open).toBe(true);

    const folder = transcriptFolder(teamSession, "pm", FIRST);
    const read = (name: string, after: number, headers?: HeadersInit) =>
      segmentResponse(
        new Request("https://fund.test/", { headers }),
        store,
        segmentPathname(folder, name),
        { after, parse: transcriptItems, lineOf: (entry) => entry.line },
      );
    const sealed = await read(one.name, 0);
    expect(sealed.headers.get("Cache-Control")).toContain("immutable");
    const growing = await read(two.name, 3);
    expect(growing.headers.get("Cache-Control")).toBe("private, no-cache");
    expect(
      ((await growing.json()) as { items: TranscriptEntry[] }).items.map(
        ({ line }) => line,
      ),
    ).toEqual([3]);
    const unchanged = await read(two.name, 4, {
      "If-None-Match": growing.headers.get("ETag") ?? "",
    });
    expect(unchanged.status).toBe(304);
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

describe("convertOldTranscripts", () => {
  /** A blob as the server stored transcripts before streams, named `<from>-<to>-<uuid>.json.gz`. */
  async function putOld(
    teamSession: string,
    agentSession: string,
    lines: number[],
    [fromLine, toLine]: [number, number],
  ) {
    const id = crypto.randomUUID();
    await store.put(
      `transcripts/${teamSession}/pm/${agentSession}/${String(fromLine)}-${String(toLine)}-${id}.json.gz`,
      gzipSync(JSON.stringify({ v: 3, entries: lines.map((n) => said(n)) })),
    );
  }

  it("keeps every line of the old blobs once, also where a joined blob overlaps its parts, and a second run writes nothing", async () => {
    await putOld(FIRST, SECOND, [0, 1], [0, 2]);
    await putOld(FIRST, SECOND, [2, 4], [2, 5]);
    await putOld(FIRST, SECOND, [0, 1, 2, 4], [0, 5]);
    await putOld(FIRST, SECOND, [5, 6], [5, 7]);
    const quiet = { log: () => {} };

    const dry = await convertOldTranscripts(store, { write: false, ...quiet });
    const before = blobFiles();
    const converted = await convertOldTranscripts(store, {
      write: true,
      ...quiet,
    });
    const after = blobFiles();
    const again = await convertOldTranscripts(store, { write: true, ...quiet });

    expect(dry).toEqual(converted);
    expect(converted).toEqual([
      expect.objectContaining({
        oldLines: 6,
        oldEntries: 6,
        newLines: 6,
        newEntries: 6,
        segments: 1,
      }),
    ]);
    expect(await streamOf(FIRST, SECOND)).toEqual([
      { sealed: true, lines: [0, 1, 2, 4, 5, 6] },
    ]);
    expect(after.length).toBe(before.length + 2);
    expect(again).toEqual([]);
    expect(blobFiles()).toEqual(after);
  });

  it("leaves a team session that is still open for a later run", async () => {
    await putOld(FIRST, SECOND, [0, 1], [0, 2]);
    const quiet = { log: () => {} };
    const before = blobFiles();

    const open = await convertOldTranscripts(store, {
      write: true,
      open: new Set([FIRST]),
      ...quiet,
    });
    const after = blobFiles();
    const closed = await convertOldTranscripts(store, {
      write: true,
      ...quiet,
    });

    expect(open).toEqual([]);
    expect(after).toEqual(before);
    expect(closed).toHaveLength(1);
  });

  it("converts the other team sessions when one cannot be read, and never fails a run for it", async () => {
    const broken = crypto.randomUUID();
    await store.put(
      `transcripts/${broken}/pm/${SECOND}/0-2-${crypto.randomUUID()}.json.gz`,
      new TextEncoder().encode("not gzip"),
    );
    await putOld(FIRST, SECOND, [0, 1], [0, 2]);
    const quiet = { log: () => {} };

    const first = await convertOldTranscripts(store, { write: true, ...quiet });

    expect(first).toEqual([
      expect.objectContaining({ agentSession: `${FIRST}/pm/${SECOND}` }),
    ]);
    expect(
      await convertOldTranscripts(store, { write: true, ...quiet }),
    ).toEqual([]);
  });
});
