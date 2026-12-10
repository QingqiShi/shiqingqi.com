import { describe, expect, it } from "vitest";
import type { PromptPart } from "#src/fund/runner/transcript-entry.ts";
import { normalizeLine } from "./normalize-line.ts";

const AT = "2026-12-04T11:02:04.655Z";
const none = { partsOf: () => undefined };

function line(fields: Record<string, unknown>): string {
  return JSON.stringify({
    timestamp: AT,
    sessionId: "s",
    uuid: "u",
    ...fields,
  });
}

describe("normalizeLine", () => {
  it("gives nothing for a line it does not know, a line that is not JSON, and the account's ids", () => {
    for (const raw of [
      "{not json",
      line({ type: "api-request", params: {} }),
      line({ type: "some-future-kind", message: { content: "x" } }),
      line({ type: "session-owner", accountUuid: "a", organizationUuid: "o" }),
      line({
        type: "attachment",
        attachment: { type: "credential_org", organizationUuid: "o" },
      }),
      line({
        type: "attachment",
        attachment: { type: "prompt_snapshot", systemPrompt: ["You are…"] },
      }),
    ]) {
      expect(normalizeLine(raw, 0, none)).toEqual([]);
    }
  });

  it("keeps the agent's text, thinking and tool calls, an empty thinking as one not shown, and drops unknown blocks", () => {
    const raw = line({
      type: "assistant",
      message: {
        content: [
          { type: "thinking", thinking: "", signature: "abc" },
          { type: "thinking", thinking: "Check the filing.", signature: "d" },
          { type: "text", text: "Looking now." },
          {
            type: "tool_use",
            id: "toolu_1",
            name: "mcp__fund__bash",
            input: { command: "ls" },
            caller: { type: "direct" },
          },
          { type: "a_block_of_a_later_version", data: 1 },
        ],
      },
    });
    expect(normalizeLine(raw, 7, none)).toEqual([
      { line: 7, at: AT, kind: "thinking", text: "" },
      { line: 7, at: AT, kind: "thinking", text: "Check the filing." },
      { line: 7, at: AT, kind: "text", text: "Looking now." },
      {
        line: 7,
        at: AT,
        kind: "tool_use",
        id: "toolu_1",
        name: "bash",
        input: { command: "ls" },
      },
    ]);
  });

  it("keeps a tool result's text and whether it failed, by the id of its call", () => {
    const raw = line({
      type: "user",
      message: {
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_1",
            content: [
              { type: "text", text: "exit code: 1" },
              { type: "image" },
            ],
            is_error: true,
          },
        ],
      },
      toolUseResult: { stdout: "exit code: 1" },
    });
    expect(normalizeLine(raw, 8, none)).toEqual([
      {
        line: 8,
        at: AT,
        kind: "tool_result",
        toolUseId: "toolu_1",
        content: "exit code: 1\n[image]",
        isError: true,
      },
    ]);
  });

  it("gives a message that the runner composed as its parts, and any other message as text with the reminders set apart", () => {
    const parts: PromptPart[] = [
      { kind: "heading", text: "Messages for you:" },
      {
        kind: "private_message",
        text: "Risk Officer (to you): Done.",
        agent: "risk",
        to: ["pm"],
        toEveryone: false,
        body: "Done.",
      },
    ];
    const composed = "Messages for you:\n\nRisk Officer (to you): Done.";
    const context = {
      partsOf: (text: string) => (text === composed ? parts : undefined),
    };
    const message = (text: string) =>
      line({ type: "user", message: { content: [{ type: "text", text }] } });

    expect(normalizeLine(message(composed), 3, context)).toEqual([
      { line: 3, at: AT, kind: "prompt", parts },
    ]);
    const midTurn = line({
      type: "attachment",
      attachment: { type: "queued_command", prompt: composed },
      rendered: [
        {
          content: `<system-reminder>\nThe user sent a new message while you were working:\n${composed}\n</system-reminder>`,
        },
      ],
    });
    expect(normalizeLine(midTurn, 5, context)).toEqual([
      { line: 5, at: AT, kind: "prompt", midTurn: true, parts },
    ]);
    expect(
      normalizeLine(
        message(
          "Carry on.\n<system-reminder>\nToday is Friday.\n</system-reminder>",
        ),
        4,
        context,
      ),
    ).toEqual([
      {
        line: 4,
        at: AT,
        kind: "prompt",
        parts: [{ kind: "text", text: "Carry on." }],
      },
      {
        line: 4,
        at: AT,
        kind: "system",
        label: "system_reminder",
        text: "Today is Friday.",
      },
    ]);
  });

  it("gives what Claude Code added by itself as a quiet line: a rendered attachment, a compaction, an interruption and the notice that a subagent ended", () => {
    expect(
      normalizeLine(
        line({
          type: "attachment",
          attachment: { type: "silent_turn_reminder", text: "…" },
          rendered: [
            {
              content:
                "<system-reminder>\nSay what you're doing.\n</system-reminder>",
            },
          ],
          renderedRole: "system",
        }),
        1,
        none,
      ),
    ).toEqual([
      {
        line: 1,
        at: AT,
        kind: "system",
        label: "silent_turn_reminder",
        text: "Say what you're doing.",
      },
    ]);
    expect(
      normalizeLine(
        line({
          type: "system",
          subtype: "compact_boundary",
          content: "Conversation compacted",
          compactMetadata: { preCompactOrganizations: ["o"] },
        }),
        2,
        none,
      ),
    ).toEqual([
      {
        line: 2,
        at: AT,
        kind: "system",
        label: "compact_boundary",
        text: "Conversation compacted",
      },
    ]);
    expect(
      normalizeLine(
        line({
          type: "user",
          isCompactSummary: true,
          message: { content: "Summary:\n1. The PM asked…" },
        }),
        3,
        none,
      ),
    ).toEqual([
      {
        line: 3,
        at: AT,
        kind: "system",
        label: "compaction",
        text: "Summary:\n1. The PM asked…",
      },
    ]);
    expect(
      normalizeLine(
        line({
          type: "user",
          message: {
            content: [{ type: "text", text: "[Request interrupted by user]" }],
          },
        }),
        4,
        none,
      ),
    ).toMatchObject([{ kind: "system", label: "interrupted" }]);
    expect(
      normalizeLine(
        line({
          type: "user",
          origin: { kind: "task-notification", producer: "session-task" },
          message: {
            content:
              "<task-notification>\n<status>completed</status>\n<result>The subagent's report.</result>\n</task-notification>",
          },
        }),
        5,
        none,
      ),
    ).toMatchObject([{ kind: "system", label: "task_notification" }]);
  });
});
