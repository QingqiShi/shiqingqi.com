import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, it } from "vitest";
import { MidTurnFeed } from "./mid-turn-feed.ts";
import { ProcessMetricsLog } from "./process-metrics-log.ts";
import { readMessage } from "./sdk-agent-sessions.ts";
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

describe("readMessage", () => {
  it("takes what the agent says only from its own agent session's result, never from a subagent it started", () => {
    const builtIn: string[] = [];
    const deps = {
      agentId: "analyst-a",
      usage: new UsageReport(),
      metrics: new ProcessMetricsLog(),
      log: () => {},
      onBuiltInTool: (name: string) => builtIn.push(name),
      hearing: () => false,
      toolNames: new Map<string, string>(),
      results: { count: 0 },
    };
    const stream = [
      assistant(null, [
        { type: "tool_use", id: "call-agent", name: "Agent", input: {} },
      ]),
      assistant("call-agent", [
        { type: "text", text: "The subagent's own words." },
        {
          type: "tool_use",
          id: "call-send",
          name: "mcp__fund__send_private_message",
          input: { to: ["pm"], message: "From the subagent." },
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

    const feed = new MidTurnFeed(
      "[go]",
      { listen: () => () => {}, take: () => undefined },
      () => {},
    );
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
});
