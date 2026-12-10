import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodeTranscript, encodeTranscript } from "./encode-transcript.ts";

describe("decodeTranscript", () => {
  it("reads a blob of the first version, whose private messages were `message` from a `seat`", () => {
    const blob = gzipSync(
      JSON.stringify({
        v: 1,
        entries: [
          {
            line: 0,
            at: "2026-12-04T13:00:00.000Z",
            kind: "prompt",
            parts: [
              { kind: "heading", text: "Messages for you:" },
              {
                kind: "message",
                text: "PM → you: look at the banks",
                seat: "pm",
                to: ["analyst-financials"],
                toEveryone: false,
                body: "look at the banks",
              },
            ],
          },
          {
            line: 1,
            at: "2026-12-04T13:00:01.000Z",
            kind: "text",
            text: "On it.",
          },
        ],
      }),
    );
    const entries = decodeTranscript(blob);
    expect(entries[0]).toMatchObject({
      parts: [
        { kind: "heading" },
        { kind: "private_message", agent: "pm", body: "look at the banks" },
      ],
    });
    expect(decodeTranscript(encodeTranscript(entries).gzipped)).toEqual(
      entries,
    );
  });
});
