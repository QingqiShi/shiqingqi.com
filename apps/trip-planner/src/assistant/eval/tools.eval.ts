import { afterEach, expect, it } from "vitest";
import { emptyUse } from "#src/ai/empty-use.ts";
import type { Researcher } from "#src/assistant/agent/research/research-agent.ts";
import { assistantSession } from "./assistant-session.ts";

const sessions: { close: () => Promise<void> }[] = [];
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((session) => session.close()));
});

const researcher: Researcher = () =>
  Promise.resolve({
    status: "ok",
    use: emptyUse(),
    items: [
      {
        kind: "eat",
        name: "Tasca do Zé",
        area: "Lisbon, Alfama",
        quote: "A small room with grilled fish.",
        url: "https://example.com/tasca",
      },
    ],
  });

async function toolsCalled(
  text: string,
  options?: Parameters<typeof assistantSession>[0],
) {
  const chat = await assistantSession({ researcher, ...options });
  sessions.push(chat);
  const turn = await chat.send(text);
  expect(turn.status).toBe("ok");
  return turn.toolCalls
    .filter(({ output }) => !JSON.stringify(output ?? null).includes("error"))
    .map(({ name }) => name);
}

it.each([
  ["read_trip", "Call read_trip and tell me how many days the trip has."],
  [
    "apply_changes",
    "Move dinner on day 1 to 9 pm. Read the trip, then save it with apply_changes.",
  ],
  [
    "propose_changes",
    "Read the trip, then propose with propose_changes that dinner on day 1 is at 9 pm.",
  ],
  [
    "ask_person",
    "Ask me with ask_person whether I prefer fish or meat for dinner.",
  ],
  ["memory", "Look at /memories with the memory tool."],
  [
    "show_cards",
    "Find lunch in Alfama, Lisbon with research, then show what it gives with show_cards.",
  ],
  ["load_skill", "Load the guide planning-itinerary with load_skill."],
])("the model can call %s", async (tool, text) => {
  expect(await toolsCalled(text)).toContain(tool);
});

it("the model can call create_trip", async () => {
  expect(
    await toolsCalled(
      "Make a trip with create_trip: 2 days in Kyoto from 10 May 2027, two adults, one walk per day.",
      { trip: "none" },
    ),
  ).toContain("create_trip");
});
