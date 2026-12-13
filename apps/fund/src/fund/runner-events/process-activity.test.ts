import { expect, it } from "vitest";
import type { RunnerEventItem } from "../runner/runner-event-item.ts";
import { processActivity } from "./process-activity.ts";

const AT = "2026-06-01T12:00:00.000Z";

function events(
  list: readonly [agent: string, event: string, name?: string][],
): RunnerEventItem[] {
  return list.map(([agent, event, name]): RunnerEventItem => ({
    at: AT,
    agent,
    event,
    fields: name === undefined ? {} : { name },
  }));
}

it("names the agents that are in a turn, each with the tool it called last in that turn, also when the events arrive in parts", () => {
  const first = processActivity(
    events([
      ["pm", "turn_start"],
      ["pm", "tool", "get_data"],
      ["pm", "turn_end"],
      ["analyst-tech", "tool", "bash"],
      ["analyst-tech", "turn_start"],
    ]),
  );
  const then = processActivity(
    events([
      ["analyst-tech", "tool", "get_data"],
      ["analyst-tech", "tool", "bash"],
      ["pm", "turn_start"],
    ]),
    first,
  );

  expect(first.working).toEqual({ "analyst-tech": null });
  expect(then.working).toEqual({ "analyst-tech": "bash", pm: null });
  expect(then.lastAt).toBe(Date.parse(AT));
});

it("gives each agent's latest context", () => {
  const context = (tokens: number, compactions = 0) => ({
    tokens,
    window: 1_000,
    compactAt: 900,
    compactions,
  });
  const reading = (fields: Record<string, number>): RunnerEventItem => ({
    at: AT,
    agent: "pm",
    event: "context",
    fields,
  });

  expect(
    processActivity([
      reading(context(200)),
      reading(context(850)),
      reading(context(400, 1)),
    ]).contexts,
  ).toEqual({ pm: context(400, 1) });
});

it("shows each sub-agent from its start to its end, and none after its agent's turn ends", () => {
  const event = (
    name: string,
    fields: RunnerEventItem["fields"] = {},
  ): RunnerEventItem => ({ at: AT, agent: "pm", event: name, fields });
  const working = processActivity([
    event("turn_start"),
    event("subagent_start", { subagent: "a", type: "researcher", about: "A" }),
    event("subagent_start", { subagent: "b", type: "bear-case", about: "B" }),
    event("subagent_tool", { subagent: "a", name: "WebSearch" }),
    event("subagent_end", { subagent: "b" }),
  ]);
  const after = processActivity([event("turn_end")], working);

  expect(Object.values(working.subagents)).toEqual([
    {
      id: "a",
      agent: "pm",
      type: "researcher",
      about: "A",
      tool: "WebSearch",
    },
  ]);
  expect(after.subagents).toEqual({});
});
