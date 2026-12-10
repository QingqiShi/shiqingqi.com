import { describe, expect, it } from "vitest";
import { UsageReport } from "./usage-report.ts";

function totals(outputTokens: number, costUSD: number) {
  return {
    "claude-haiku-5-5": {
      inputTokens: 0,
      outputTokens,
      cacheReadInputTokens: 0,
      cacheCreationInputTokens: 0,
      webSearchRequests: 0,
      costUSD,
      contextWindow: 0,
      maxOutputTokens: 0,
    },
  };
}

describe("UsageReport", () => {
  it("counts each turn of a resumed agent session once, although every result gives the agent session's running total", () => {
    const usage = new UsageReport();
    usage.result("pm", "session-1", 1, totals(100, 1));
    usage.result("pm", "session-1", 3, totals(250, 3), true);
    usage.result("risk", "session-2", 2, totals(40, 2));

    const summary = usage.summary();
    expect(summary.costUsd).toBe(5);
    expect(summary.modelUsage["claude-haiku-5-5"].outputTokens).toBe(290);
    expect(summary.hearing.costUsd).toBe(2);
    expect(summary.hearing.modelUsage["claude-haiku-5-5"].outputTokens).toBe(
      150,
    );
  });

  it("treats a result whose total went down as a count that started again", () => {
    const usage = new UsageReport();
    usage.result("pm", "session-1", 3, totals(250, 3));
    usage.result("pm", "session-1", 1, totals(100, 1));

    expect(usage.summary().costUsd).toBe(4);
  });
});
