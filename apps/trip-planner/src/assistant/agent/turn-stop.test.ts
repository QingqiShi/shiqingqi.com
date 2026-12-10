import { PGlite } from "@electric-sql/pglite";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { emptyUse } from "#src/ai/empty-use.ts";
import { transcript } from "#src/assistant/http/transcript.ts";
import { changes } from "#src/assistant/store/changes.ts";
import { conversations } from "#src/assistant/store/conversations.ts";
import { users } from "#src/db/auth-schema.ts";
import { schema } from "#src/db/schema.ts";
import { TRIPS_MIGRATIONS_FOLDER } from "#src/db/trips-migrations-folder.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import sampleTrip from "#src/trips/sample-trip.json";
import type { AttachmentReader } from "./attachment-reader/attachment-reader-agent.ts";
import { conversationMessages } from "./conversation-messages.ts";
import type { Researcher } from "./research/research-agent.ts";
import { runTurn } from "./run-turn.ts";
import { tripView } from "./trip-view.ts";
import type { TurnEvent } from "./turn-events.ts";
import { STOPPED_EVENT } from "./turn-stop.ts";

type CallOptions = Parameters<MockLanguageModelV4["doStream"]>[0];
type StreamPart =
  Awaited<
    ReturnType<MockLanguageModelV4["doStream"]>
  >["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};

let client: PGlite;
let db: TripsDb;

beforeAll(async () => {
  // The memory tool is made from the provider, which asks for a key. The stub model calls no API.
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key-never-sent");
  client = await PGlite.create();
  db = drizzle({ client, schema });
  await migrate(drizzle({ client }), {
    migrationsFolder: TRIPS_MIGRATIONS_FOLDER,
  });
});

afterAll(() => client.close());

function text(words: string): StreamPart[] {
  return [
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: words },
    { type: "text-end", id: "t" },
  ];
}

function toolCall(
  toolCallId: string,
  toolName: string,
  input: unknown,
): StreamPart {
  return {
    type: "tool-call",
    toolCallId,
    toolName,
    input: JSON.stringify(input),
  };
}

const TOOLS_END: StreamPart = {
  type: "finish",
  usage,
  finishReason: { unified: "tool-calls", raw: "tool_use" },
};

const DONE: StreamPart[] = [
  ...text("Done."),
  { type: "finish", usage, finishReason: { unified: "stop", raw: "end_turn" } },
];

/** A model that writes some parts and then hangs, as a slow answer does. */
function hangingAfter(parts: readonly StreamPart[]) {
  return new ReadableStream<StreamPart>({
    start(controller) {
      for (const part of parts) controller.enqueue(part);
    },
  });
}

type Step = () =>
  Promise<ReadableStream<StreamPart>> | ReadableStream<StreamPart>;

async function newConversation() {
  const userId = crypto.randomUUID();
  await db
    .insert(users)
    .values({ id: userId, email: `${crypto.randomUUID()}@example.com` });
  const { tripId, conversationId } = await asViewer(db, userId, async (tx) => {
    const [{ id }] = await tx
      .select({ id: sql<string>`id` })
      .from(
        sql`public.trips_create(${JSON.stringify(sampleTrip)}::jsonb) as id`,
      );
    const conversation = await conversations.current(tx, id);
    if (!conversation) throw new Error("No conversation.");
    return { tripId: id, conversationId: conversation.id };
  });
  const readTrip = async () => {
    const trip = await asViewer(db, userId, (tx) => tripView.read(tx, tripId));
    if (!trip) throw new Error("No trip.");
    return trip;
  };
  const laterDinner = async (time: string) =>
    toolCall(`call_${time}`, "change_trip", {
      askFirst: false,
      version: tripView.version(await readTrip()),
      summary: `Dinner at ${time}`,
      ops: [{ op: "setEvent", id: "m0dinner", fields: { time } }],
    });
  const turn = async (
    steps: readonly Step[],
    onEvent?: (event: TurnEvent) => Promise<unknown>,
    researcher?: Researcher,
    attachmentReader?: AttachmentReader,
  ) => {
    const calls: CallOptions[] = [];
    const started = await runTurn({
      db,
      userId,
      askerName: "Ana",
      conversationId,
      text: "Dinner later, please",
      model: new MockLanguageModelV4({
        doStream: async (options) => {
          calls.push(options);
          return { stream: await steps[calls.length - 1]() };
        },
      }),
      researcher,
      attachmentReader,
      attachments: attachmentReader && [
        {
          name: "booking.pdf",
          kind: "pdf",
          mediaType: "application/pdf",
          data: new Uint8Array([1]),
        },
      ],
      skills: () => Promise.resolve([]),
    });
    if (started.status !== "started") throw new Error(started.status);
    for await (const event of started.events) await onEvent?.(event);
    return { status: await started.finished, calls };
  };
  const stop = () =>
    asViewer(db, userId, async (tx) => {
      const conversation = await conversations.get(tx, conversationId);
      if (!conversation?.runningTurnId) throw new Error("No turn runs.");
      await conversations.stopTurn(
        tx,
        conversationId,
        conversation.runningTurnId,
      );
    });
  const dinnerTime = async () =>
    (await readTrip()).days[0].events.find(({ id }) => id === "m0dinner")?.time;
  const read = () =>
    asViewer(db, userId, async (tx) => {
      const entries = await conversationMessages.read(tx, conversationId);
      const changeRows = await changes.list(tx, conversationId);
      return {
        history: conversationMessages.forModel(entries),
        shown: transcript.build(entries, changeRows),
      };
    });
  return { turn, stop, dinnerTime, laterDinner, read };
}

/** The ids of the calls of our own tools, and of the results, in a prompt as the model gets it. */
function callsAndResults(prompt: CallOptions["prompt"]) {
  const ids = (type: "tool-call" | "tool-result") =>
    prompt.flatMap((message) =>
      typeof message.content === "string"
        ? []
        : message.content.flatMap((part) =>
            part.type === type ? [part.toolCallId] : [],
          ),
    );
  return { calls: ids("tool-call"), results: ids("tool-result") };
}

/** The API takes a system message in a conversation only after a user's message. The first is the instructions. */
function expectSystemOnlyAfterUser(prompt: CallOptions["prompt"]) {
  const before = prompt.flatMap(({ role }, i) =>
    i > 0 && role === "system" ? [prompt[i - 1].role] : [],
  );
  expect(new Set(before)).toEqual(new Set(["user"]));
}

it("keeps what a stopped turn saved and what the user saw, and the next turn goes on from a valid history", async () => {
  const conversation = await newConversation();
  const { status, calls } = await conversation.turn(
    [
      async () =>
        convertArrayToReadableStream([
          await conversation.laterDinner("21:00"),
          TOOLS_END,
        ]),
      () =>
        hangingAfter([
          { type: "reasoning-start", id: "r" },
          { type: "reasoning-delta", id: "r", delta: "Unsigned thought" },
          { type: "reasoning-end", id: "r" },
          ...text("Dinner is now at nine, and next "),
          toolCall("call_never_run", "read_trip", {}),
        ]),
    ],
    async (event) => {
      if (event.type === "text") await conversation.stop();
    },
  );

  expect(status).toBe("stopped");
  expect(await conversation.dinnerTime()).toBe("21:00");
  const { shown } = await conversation.read();
  expect(shown).toMatchObject([
    { type: "member" },
    { type: "change", status: "applied", canUndo: true },
    { type: "assistant", text: "Dinner is now at nine, and next" },
    { type: "stopped" },
  ]);

  const next = await conversation.turn([
    () => convertArrayToReadableStream(DONE),
  ]);
  expect(next.status).toBe("ok");
  const [{ prompt }] = next.calls;
  const sent = JSON.stringify(prompt);
  expect(sent).toContain("Dinner is now at nine, and next");
  expect(sent).not.toContain("Unsigned thought");
  expect(
    prompt
      .filter((message) => JSON.stringify(message).includes(STOPPED_EVENT))
      .map(({ role }) => role),
  ).toEqual(["system"]);
  expectSystemOnlyAfterUser(prompt);
  expect(callsAndResults(prompt)).toEqual({
    calls: ["call_21:00"],
    results: ["call_21:00"],
  });
  const before = calls[1].prompt.map(({ content }) => content);
  expect(prompt.slice(0, before.length).map(({ content }) => content)).toEqual(
    before,
  );
});

it("starts no tool after the stop is stored, also before the turn has found it", async () => {
  const conversation = await newConversation();
  const before = await conversation.dinnerTime();

  const { status } = await conversation.turn([
    async () => {
      const change = await conversation.laterDinner("22:00");
      await conversation.stop();
      return convertArrayToReadableStream([
        change,
        toolCall("call_memory", "memory", {
          command: "create",
          path: "/memories/me/dinner.md",
          file_text: "Dinner at ten.",
        }),
        TOOLS_END,
      ]);
    },
    () => hangingAfter([]),
  ]);

  expect(status).toBe("stopped");
  expect(await conversation.dinnerTime()).toBe(before);
  const { shown } = await conversation.read();
  expect(shown.map((item) => item.type)).not.toContain("change");
  expect(shown.map((item) => item.type)).not.toContain("remembered");
});

it("stops a search that runs, and starts no step after it", async () => {
  const conversation = await newConversation();
  const { status, calls } = await conversation.turn(
    [
      () =>
        convertArrayToReadableStream([
          ...text("Let me look."),
          toolCall("call_search", "research", {
            kind: "stay",
            find: "a hotel",
            area: "Porto",
            dates: { from: "2026-05-04", to: "2026-05-05" },
            people: 2,
            language: "en",
          }),
          TOOLS_END,
        ]),
    ],
    async (event) => {
      if (event.type === "tool" && event.state === "start") {
        await conversation.stop();
      }
    },
    (_request, signal) =>
      new Promise((resolve) => {
        signal.addEventListener("abort", () => {
          resolve({ status: "unavailable", use: emptyUse(), timedOut: true });
        });
      }),
  );

  expect(status).toBe("stopped");
  expect(calls).toHaveLength(1);
  const next = await conversation.turn([
    () => convertArrayToReadableStream(DONE),
  ]);
  expect(callsAndResults(next.calls[0].prompt)).toEqual({
    calls: ["call_search"],
    results: ["call_search"],
  });
});

it("stops while the files of the message are read, and does not say that they could not be read", async () => {
  const conversation = await newConversation();
  const { status } = await conversation.turn(
    [() => hangingAfter([])],
    undefined,
    undefined,
    async (_files, signal) => {
      const aborted = new Promise((resolve) => {
        signal.addEventListener("abort", resolve);
      });
      await conversation.stop();
      await aborted;
      return { status: "failed", use: emptyUse(), timedOut: true };
    },
  );

  expect(status).toBe("stopped");
  const { shown } = await conversation.read();
  expect(shown).toMatchObject([
    { type: "member", attachments: [{ state: "stopped" }] },
    { type: "stopped" },
  ]);
  const next = await conversation.turn([
    () => convertArrayToReadableStream(DONE),
  ]);
  expect(next.status).toBe("ok");
  const [{ prompt }] = next.calls;
  expect(JSON.stringify(prompt.at(-1))).toContain(STOPPED_EVENT);
  expectSystemOnlyAfterUser(prompt);
});
