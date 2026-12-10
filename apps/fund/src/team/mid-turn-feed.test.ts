import { describe, expect, it } from "vitest";
import { MidTurnFeed } from "./mid-turn-feed.ts";
import type { MidTurn } from "./types.ts";

/** An agent for which one message waits, and what became of it. */
function oneMessage() {
  const fate: string[] = [];
  let taken = false;
  const midTurn: MidTurn = {
    listen: () => () => {},
    take: () => {
      if (taken) return undefined;
      taken = true;
      return {
        text: "[stop]",
        parts: [],
        delivered: () => fate.push("delivered"),
        returned: () => fate.push("returned"),
      };
    },
  };
  const feed = new MidTurnFeed("[go]", midTurn, () => {});
  const input = feed.input();
  return { feed, input, fate };
}

const toolUse = {
  type: "assistant",
  parent_tool_use_id: null,
  message: { content: [{ type: "tool_use", id: "t1", name: "look_up" }] },
};
const toolResult = {
  type: "user",
  parent_tool_use_id: null,
  message: { content: [{ type: "tool_result", tool_use_id: "t1" }] },
};
const result = (text: string, uuids: string[] = []) => ({
  type: "result",
  subtype: "success",
  result: text,
  user_message_uuids: uuids,
});

describe("MidTurnFeed", () => {
  it("sends a message while a tool call runs, and ends the input at the result once the agent process has started it", async () => {
    const { feed, input, fate } = oneMessage();
    expect((await input.next()).value?.message.content).toBe("[go]");
    feed.read(toolUse);
    const pushed = (await input.next()).value;
    expect(pushed?.message.content).toBe("[stop]");
    expect(pushed?.priority).toBe("next");
    feed.read(toolResult);
    feed.read({
      type: "command_lifecycle",
      state: "started",
      command_uuid: pushed?.uuid,
    });
    expect(fate).toEqual(["delivered"]);
    feed.read(result("[report]"));
    expect(feed.said()).toBe("[report]");
    expect((await input.next()).done).toBe(true);
    feed.close();
    expect(fate).toEqual(["delivered"]);
  });

  it("keeps the input open past a result that came before the message, and joins the texts of both results", async () => {
    const { feed, input, fate } = oneMessage();
    await input.next();
    feed.read(toolUse);
    const pushed = (await input.next()).value;
    feed.read(toolResult);
    feed.read(result("[report]"));
    const next = input.next();
    feed.read(result("[stopped]", [pushed?.uuid ?? ""]));
    expect(feed.said()).toBe("[report]\n\n[stopped]");
    expect((await next).done).toBe(true);
    expect(fate).toEqual(["delivered"]);
  });

  it("counts only the last result when no message was waiting before it, as after a subagent in the background", async () => {
    const { feed, input } = oneMessage();
    await input.next();
    feed.read(result("[waiting for the subagent]"));
    feed.read(result("[report]"));
    expect(feed.said()).toBe("[report]");
  });

  it("sends nothing while no tool call runs, and gives back at the end what the agent did not get", async () => {
    const { feed, input, fate } = oneMessage();
    await input.next();
    feed.offer();
    expect(fate).toEqual([]);
    feed.read(toolUse);
    await input.next();
    feed.close();
    expect(fate).toEqual(["returned"]);
  });
});
