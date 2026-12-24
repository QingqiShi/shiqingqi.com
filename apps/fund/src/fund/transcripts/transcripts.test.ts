import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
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
import { loadTranscriptIndex } from "./load-transcript-index.ts";
import { transcriptFolder, transcriptItems } from "./transcript-folder.ts";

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
    v: 4,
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

  it("keeps a sub-agent's transcript apart from the transcript of the agent that started it", async () => {
    const teamSession = await openSession();
    const subagent = "toolu_01ResearcherCall";
    await call(segment(FIRST, 0, 1), { teamSession });
    await call({ ...segment(SECOND, 0, 2), subagent }, { teamSession });

    const sessionsOf = async (agent: string) =>
      (
        await loadTranscriptIndex(db, store, {
          teamSessionId: teamSession,
          agent,
        })
      )?.agentSessions.map(({ id }) => id);
    expect(await sessionsOf("pm")).toEqual([FIRST]);
    expect(await sessionsOf(subagent)).toEqual([SECOND]);
    expect(
      await call(
        { ...segment(SECOND, 0, 1), subagent: "../pm" },
        { teamSession },
      ),
    ).toMatchObject({ status: 400 });
  });

  it("still takes and reads the entries of a runner process that started before entries named their model", async () => {
    const teamSession = await openSession();
    expect(
      await call({ ...segment(FIRST, 0, 1), v: 3 }, { teamSession }),
    ).toMatchObject({ status: 200 });
    expect(transcriptItems({ v: 3, items: [said(0)] })).toEqual([said(0)]);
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
