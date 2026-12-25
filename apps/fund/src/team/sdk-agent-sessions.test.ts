import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { ProcessMetricsLog } from "./process-metrics-log.ts";
import { readMessage, type ReadDeps } from "./sdk-agent-sessions.ts";
import { TurnInput } from "./turn-input.ts";
import type { SubagentEvent } from "./types.ts";
import { UsageReport } from "./usage-report.ts";

/** A message as the agent process sends it: a line of JSON. */
function message(fields: Record<string, unknown>): SDKMessage {
  return JSON.parse(
    JSON.stringify({ session_id: "session-1", uuid: "uuid", ...fields }),
  ) as SDKMessage;
}

function assistant(parent: string | null, content: unknown[]): SDKMessage {
  return message({
    type: "assistant",
    parent_tool_use_id: parent,
    message: { model: "claude-haiku-5-5", content },
  });
}

function depsFor(
  builtIn: string[],
  subagentEvents: SubagentEvent[] = [],
): ReadDeps {
  return {
    agentId: "pm",
    usage: new UsageReport(),
    metrics: new ProcessMetricsLog(),
    log: () => {},
    onBuiltInTool: (name) => builtIn.push(name),
    onSubagent: (event) => subagentEvents.push(event),
    subagents: new Set(),
    startedBy: new Map(),
    toolNames: new Map(),
    results: { count: 0 },
  };
}

describe("readMessage", () => {
  it("takes what the agent says only from its own agent session's result, never from a subagent it started", () => {
    const builtIn: string[] = [];
    const deps = depsFor(builtIn);
    const stream = [
      assistant(null, [
        { type: "tool_use", id: "call-agent", name: "Agent", input: {} },
      ]),
      assistant("call-agent", [
        { type: "text", text: "The subagent's own words." },
        {
          type: "tool_use",
          id: "call-send",
          name: "mcp__fund__get_cases",
          input: {},
        },
        { type: "tool_use", id: "call-fetch", name: "WebFetch", input: {} },
      ]),
      message({
        type: "result",
        subtype: "success",
        result: "The agent's own words.",
        total_cost_usd: 0,
        modelUsage: {},
      }),
    ];

    const feed = new TurnInput("[go]");
    const reads = stream.map((each) => {
      feed.read(each);
      return readMessage(each, deps);
    });

    expect(reads.filter((read) => read !== undefined)).toEqual([
      { failed: undefined },
    ]);
    expect(feed.said()).toBe("The agent's own words.");
    expect(builtIn).toEqual(["Agent"]);
  });

  it("follows each subagent from its task's start to its end, and no other task", () => {
    const builtIn: string[] = [];
    const events: SubagentEvent[] = [];
    const deps = depsFor(builtIn, events);
    const stream = [
      message({
        type: "system",
        subtype: "task_started",
        task_id: "task-shell",
        tool_use_id: "call-bash",
        description: "a command",
        task_type: "local_bash",
      }),
      message({
        type: "system",
        subtype: "task_started",
        task_id: "task-research",
        tool_use_id: "call-agent",
        description: "Rates research",
        subagent_type: "researcher",
        task_type: "local_agent",
      }),
      assistant("call-agent", [
        {
          type: "tool_use",
          id: "call-data",
          name: "mcp__fund__get_data",
          input: {},
        },
      ]),
      message({
        type: "system",
        subtype: "task_notification",
        task_id: "task-shell",
        tool_use_id: "call-bash",
        status: "completed",
        output_file: "",
        summary: "",
      }),
      message({
        type: "system",
        subtype: "task_notification",
        task_id: "task-research",
        tool_use_id: "call-agent",
        status: "completed",
        output_file: "",
        summary: "",
      }),
    ];

    for (const each of stream) readMessage(each, deps);

    expect(events).toEqual([
      {
        kind: "start",
        id: "call-agent",
        type: "researcher",
        about: "Rates research",
      },
      { kind: "tool", id: "call-agent", name: "get_data" },
      { kind: "end", id: "call-agent" },
    ]);
    expect(builtIn).toEqual([]);
    expect(deps.subagents.size).toBe(0);
  });

  it("knows a sub-agent that a message set to work again by the call that first started it", () => {
    const events: SubagentEvent[] = [];
    const deps = depsFor([], events);
    const task = (subtype: string, call: string) =>
      message({
        type: "system",
        subtype,
        task_id: "task-research",
        tool_use_id: call,
        ...(subtype === "task_started"
          ? {
              description: "Rates research",
              subagent_type: "researcher",
              task_type: "local_agent",
            }
          : { status: "completed", output_file: "", summary: "" }),
      });
    // The order and the ids are those of Claude Agent SDK 0.3.354.
    const stream = [
      task("task_started", "call-agent"),
      task("task_notification", "call-agent"),
      task("task_started", "call-send"),
      assistant("call-agent", [
        { type: "tool_use", id: "call-search", name: "WebSearch", input: {} },
      ]),
      task("task_notification", "call-send"),
    ];

    for (const each of stream) readMessage(each, deps);

    const start = {
      kind: "start",
      id: "call-agent",
      type: "researcher",
      about: "Rates research",
    };
    expect(events).toEqual([
      start,
      { kind: "end", id: "call-agent" },
      start,
      { kind: "tool", id: "call-agent", name: "WebSearch" },
      { kind: "end", id: "call-agent" },
    ]);
  });
});
