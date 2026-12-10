import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PromptPart } from "#src/fund/runner/transcript-entry.ts";
import type { ServerAnswer } from "./server-client.ts";
import {
  TranscriptReporter,
  type TranscriptChunk,
} from "./transcript-reporter.ts";
import { withoutSecrets } from "./without-secrets.ts";

const SESSION = "0a1b2c3d-1111-4222-8333-444455556666";
const AT = "2026-12-04T11:02:04.655Z";

const RUNNER_SECRET = "runner-secret-7f3a";
const SEC_IDENTITY = "Research Desk desk@sec.example";
const SECRETS = [RUNNER_SECRET, SEC_IDENTITY];

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "transcript-reporter-"));
  file = path.join(dir, `${SESSION}.jsonl`);
  writeFileSync(file, "");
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

function reporter(answer: (chunk: TranscriptChunk) => ServerAnswer) {
  const sent: TranscriptChunk[] = [];
  const logged: string[] = [];
  const made = new TranscriptReporter({
    send: (_agent, chunk) => {
      sent.push(chunk);
      return Promise.resolve(answer(chunk));
    },
    fileOf: (id) => (id === SESSION ? file : undefined),
    clean: (text) => withoutSecrets(text, SECRETS),
    log: (line) => logged.push(line),
    tickMs: 3_600_000,
  });
  made.watch("pm", SESSION);
  return { made, sent, logged };
}

const kept = (chunk: TranscriptChunk): ServerAnswer => ({
  ok: true,
  body: { toLine: chunk.toLine, kept: true },
});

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
            {
              type: "tool_result",
              tool_use_id: "t1",
              content: SEC_IDENTITY,
            },
          ],
        },
      },
      {
        type: "user",
        isCompactSummary: true,
        message: { content: `Summary: ${RUNNER_SECRET} was used` },
      },
    );
    const { made, sent } = reporter(kept);
    made.composed("pm", prompt, parts);
    await made.close();

    const body = JSON.stringify(sent);
    expect(sent.flatMap((chunk) => chunk.entries).map((e) => e.kind)).toEqual([
      "prompt",
      "system",
      "thinking",
      "text",
      "tool_use",
      "tool_result",
      "system",
    ]);
    expect(sent[0].entries[0]).toMatchObject({
      kind: "prompt",
      parts: [
        { kind: "heading" },
        { kind: "private_message", agent: "risk", body: "see …" },
      ],
    });
    expect(body).not.toContain(RUNNER_SECRET);
    expect(body).not.toContain("desk@sec.example");
  });

  it("resumes from the line the server already has, sends a part again after a server error, and sends each line once", async () => {
    write(
      {
        type: "assistant",
        message: { content: [{ type: "text", text: "one" }] },
      },
      { type: "api-request", params: {} },
      {
        type: "assistant",
        message: { content: [{ type: "text", text: "two" }] },
      },
    );
    const answers: ((chunk: TranscriptChunk) => ServerAnswer)[] = [
      () => ({
        ok: false,
        status: 503,
        body: { error: { code: "still_running" } },
      }),
      () => ({ ok: true, body: { toLine: 1, kept: false } }),
    ];
    const { made, sent } = reporter((chunk) =>
      (answers.shift() ?? kept)(chunk),
    );
    made.nudge(SESSION);
    await made.close();

    expect(sent.map(({ fromLine, toLine }) => [fromLine, toLine])).toEqual([
      [0, 3],
      [0, 3],
      [1, 3],
    ]);
    expect(sent[2].entries).toMatchObject([{ line: 2, text: "two" }]);
  });

  it("stops for good, with one line in the log, when the site keeps no transcripts", async () => {
    write({
      type: "assistant",
      message: { content: [{ type: "text", text: "one" }] },
    });
    const { made, sent, logged } = reporter(() => ({
      ok: false,
      status: 503,
      body: { error: { code: "not_configured" } },
    }));
    made.nudge(SESSION);
    await made.close();
    write({
      type: "assistant",
      message: { content: [{ type: "text", text: "two" }] },
    });
    made.nudge(SESSION);
    await made.close();

    expect(sent).toHaveLength(1);
    expect(logged).toHaveLength(1);
  });
});
