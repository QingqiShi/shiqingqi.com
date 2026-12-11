import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localBlobStore } from "#src/fund/blobs/local-blob-store.ts";
import type { BlobStore } from "#src/fund/blobs/types.ts";
import type {
  PromptPart,
  TranscriptEntry,
} from "#src/fund/runner/transcript-entry.ts";
import { ServerError } from "#src/fund/server-error.ts";
import { segmentPathname } from "#src/fund/streams/segment-name.ts";
import {
  decodeSegment,
  listSegments,
} from "#src/fund/streams/write-segment.ts";
import {
  transcriptFolder,
  transcriptItems,
} from "#src/fund/transcripts/transcript-folder.ts";
import { writeTranscriptSegment } from "#src/fund/transcripts/write-transcript-segment.ts";
import type { ServerAnswer } from "./server-client.ts";
import {
  TranscriptReporter,
  type TranscriptSegment,
} from "./transcript-reporter.ts";
import { withoutSecrets } from "./without-secrets.ts";

const SESSION = "0a1b2c3d-1111-4222-8333-444455556666";
const TEAM_SESSION = "11111111-1111-4111-8111-111111111111";
const AT = "2026-12-04T11:02:04.655Z";
const SEGMENT_BYTES = 400;

const RUNNER_SECRET = "runner-secret-7f3a";
const SEC_IDENTITY = "Research Desk desk@sec.example";
const SECRETS = [RUNNER_SECRET, SEC_IDENTITY];

let dir: string;
let file: string;
let store: BlobStore;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "transcript-reporter-"));
  file = path.join(dir, `${SESSION}.jsonl`);
  writeFileSync(file, "");
  store = localBlobStore(path.join(dir, "blobs"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(...lines: Record<string, unknown>[]) {
  appendFileSync(
    file,
    lines
      .map((fields) => `${JSON.stringify({ timestamp: AT, ...fields })}\n`)
      .join(""),
  );
}

function said(...texts: string[]) {
  write(
    ...texts.map((text) => ({
      type: "assistant",
      message: { content: [{ type: "text", text }] },
    })),
  );
}

/** The server's own handling of `write_transcript_segment`, on a local store. */
async function server(
  agentId: string,
  { v: _v, agentSessionId, ...segment }: TranscriptSegment,
): Promise<ServerAnswer> {
  try {
    return {
      ok: true,
      body: await writeTranscriptSegment(store, {
        teamSessionId: TEAM_SESSION,
        agent: agentId,
        agentSessionId,
        segment,
      }),
    };
  } catch (error) {
    if (!(error instanceof ServerError)) throw error;
    return {
      ok: false,
      status: error.status,
      body: { error: { code: error.code } },
    };
  }
}

function reporter(
  answer: (
    segment: TranscriptSegment,
  ) => ServerAnswer | Promise<ServerAnswer> = (segment) =>
    server("pm", segment),
) {
  const sent: TranscriptSegment[] = [];
  const logged: string[] = [];
  const made = new TranscriptReporter({
    send: (_agent, segment) => {
      sent.push(segment);
      return Promise.resolve(answer(segment));
    },
    fileOf: (id) => (id === SESSION ? file : undefined),
    clean: (text) => withoutSecrets(text, SECRETS),
    log: (line) => logged.push(line),
    tickMs: 3_600_000,
    segmentBytes: SEGMENT_BYTES,
  });
  made.watch("pm", SESSION);
  return { made, sent, logged };
}

/** The stream as the store has it: each segment's texts, and whether it is sealed. */
async function stream() {
  const folder = transcriptFolder(TEAM_SESSION, "pm", SESSION);
  return Promise.all(
    (await listSegments(store, folder)).map(async ({ name }) => {
      const body = decodeSegment(
        (await store.get(segmentPathname(folder, name))) ?? new Uint8Array(),
      );
      const entries = transcriptItems(body);
      return {
        sealed: body.sealed,
        entries,
        texts: entries.map((entry: TranscriptEntry) =>
          "text" in entry ? entry.text : entry.kind,
        ),
      };
    }),
  );
}

const texts = (from: number, to: number) =>
  Array.from(
    { length: to - from },
    (_, index) => `line ${String(from + index)}`,
  );

describe("TranscriptReporter", () => {
  it("sends no secret of the runner in any text of a transcript", async () => {
    const prompt = `Messages for you:\n\nRisk Officer (to you): see ${RUNNER_SECRET}`;
    const parts: PromptPart[] = [
      { kind: "heading", text: "Messages for you:" },
      {
        kind: "private_message",
        text: `Risk Officer (to you): see ${RUNNER_SECRET}`,
        agent: "risk",
        to: ["pm"],
        toEveryone: false,
        body: `see ${RUNNER_SECRET}`,
      },
    ];
    write(
      { type: "user", message: { content: [{ type: "text", text: prompt }] } },
      {
        type: "attachment",
        attachment: { type: "session_context" },
        rendered: [
          {
            content:
              "<system-reminder>\nThe user's email address is desk@sec.example.\n</system-reminder>",
          },
        ],
      },
      {
        type: "assistant",
        message: {
          content: [
            { type: "thinking", thinking: `the token is ${RUNNER_SECRET}` },
            { type: "text", text: `Told ${SEC_IDENTITY}` },
            {
              type: "tool_use",
              id: "t1",
              name: "mcp__fund__bash",
              input: {
                command: `echo ${RUNNER_SECRET}`,
                nested: [{ [RUNNER_SECRET]: "desk@sec.example" }],
              },
            },
          ],
        },
      },
      {
        type: "user",
        message: {
          content: [
            { type: "tool_result", tool_use_id: "t1", content: SEC_IDENTITY },
          ],
        },
      },
      {
        type: "user",
        isCompactSummary: true,
        message: { content: `Summary: ${RUNNER_SECRET} was used` },
      },
    );
    const { made, sent } = reporter();
    made.composed("pm", prompt, parts);
    await made.close();

    const body = JSON.stringify(sent);
    const entries = (await stream()).flatMap((segment) => segment.entries);
    expect(entries.map((e) => e.kind)).toEqual([
      "prompt",
      "system",
      "thinking",
      "text",
      "tool_use",
      "tool_result",
      "system",
    ]);
    expect(entries[0]).toMatchObject({
      kind: "prompt",
      parts: [
        { kind: "heading" },
        { kind: "private_message", agent: "risk", body: "see …" },
      ],
    });
    expect(body).not.toContain(RUNNER_SECRET);
    expect(body).not.toContain("desk@sec.example");
  });

  it("stores each line once across segments and runner processes: a new process starts after what an earlier one stored, sealed or not", async () => {
    said(...texts(0, 6));
    const first = reporter();
    await first.made.close();
    said(...texts(6, 9));
    await reporter().made.close();
    said(...texts(9, 12));
    // A process that ends without closing leaves its last segment unsealed.
    reporter().made.nudge(SESSION);
    await vi.waitFor(async () => {
      expect((await stream()).flatMap((segment) => segment.texts)).toEqual(
        texts(0, 12),
      );
    });
    said(...texts(12, 14));
    const last = reporter();
    await last.made.close();

    const stored = await stream();
    expect(stored.flatMap((segment) => segment.texts)).toEqual(texts(0, 14));
    expect(stored.length).toBeGreaterThan(3);
    expect(stored.filter((segment) => !segment.sealed)).toHaveLength(1);
    expect(stored.at(-1)?.sealed).toBe(true);
  });

  it("keeps the lines while the server cannot take them, then stores them in order", async () => {
    said(...texts(0, 10));
    let down = true;
    const { made, sent } = reporter((segment) =>
      down && segment.items.length > 0
        ? { ok: false, status: 503, body: { error: { code: "busy" } } }
        : server("pm", segment),
    );
    made.nudge(SESSION);
    await vi.waitFor(() => {
      expect(sent.length).toBe(2);
    });
    down = false;
    await made.close();

    expect((await stream()).flatMap((segment) => segment.texts)).toEqual(
      texts(0, 10),
    );
  });

  it("drops only the entries of a denied write and goes on with the stream", async () => {
    said("kept");
    const { made, logged } = reporter((segment) =>
      segment.items.some((entry) => "text" in entry && entry.text === "bad")
        ? { ok: false, status: 400, body: { error: { code: "invalid_input" } } }
        : server("pm", segment),
    );
    made.nudge(SESSION);
    await vi.waitFor(async () => {
      expect((await stream()).flatMap((segment) => segment.texts)).toEqual([
        "kept",
      ]);
    });
    said("bad");
    made.nudge(SESSION);
    await vi.waitFor(() => {
      expect(logged).toHaveLength(1);
    });
    said("after");
    await made.close();

    expect((await stream()).flatMap((segment) => segment.texts)).toEqual([
      "kept",
      "after",
    ]);
    expect(logged).toHaveLength(1);
  });

  it("keeps the lines of a write whose answer was lost when a later write of the same segment is denied", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    said("kept");
    let lost = true;
    const { made, logged } = reporter(async (segment) => {
      if (
        segment.items.some((entry) => "text" in entry && entry.text === "bad")
      ) {
        return {
          ok: false,
          status: 400,
          body: { error: { code: "invalid_input" } },
        };
      }
      const answer = await server("pm", segment);
      if (lost && segment.items.length > 0) {
        lost = false;
        throw new Error("The connection dropped before the answer came.");
      }
      return answer;
    });
    made.nudge(SESSION);
    await vi.waitFor(async () => {
      expect((await stream()).flatMap((segment) => segment.texts)).toEqual([
        "kept",
      ]);
    });
    // The lost answer made the reporter wait before it sends again.
    vi.setSystemTime(Date.now() + 3_600_000);
    said("bad");
    made.nudge(SESSION);
    await vi.waitFor(() => {
      expect(logged).toHaveLength(1);
    });
    said("after");
    await made.close();

    expect((await stream()).flatMap((segment) => segment.texts)).toEqual([
      "kept",
      "after",
    ]);
    vi.useRealTimers();
  });

  it("stops for good, with one line in the log, when the site keeps no transcripts", async () => {
    said("one");
    const { made, sent, logged } = reporter(() => ({
      ok: false,
      status: 503,
      body: { error: { code: "not_configured" } },
    }));
    made.nudge(SESSION);
    await made.close();
    said("two");
    made.nudge(SESSION);
    await made.close();

    expect(sent).toHaveLength(1);
    expect(logged).toHaveLength(1);
  });
});
