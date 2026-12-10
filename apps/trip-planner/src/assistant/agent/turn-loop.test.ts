import { PGlite } from "@electric-sql/pglite";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { conversations } from "#src/assistant/store/conversations.ts";
import { users } from "#src/db/auth-schema.ts";
import { schema } from "#src/db/schema.ts";
import { TRIPS_MIGRATIONS_FOLDER } from "#src/db/trips-migrations-folder.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import sampleTrip from "#src/trips/sample-trip.json";
import { conversationMessages } from "./conversation-messages.ts";
import { runTurn } from "./run-turn.ts";

type CallOptions = Parameters<MockLanguageModelV4["doStream"]>[0];
type StreamPart =
  Awaited<
    ReturnType<MockLanguageModelV4["doStream"]>
  >["stream"] extends ReadableStream<infer Part>
    ? Part
    : never;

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

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

let calls = 0;
function toolStep(toolName: string, input: unknown): StreamPart[] {
  return [
    {
      type: "tool-call",
      toolCallId: `toolu_${String(++calls)}`,
      toolName,
      input: JSON.stringify(input),
    },
    {
      type: "finish",
      usage,
      finishReason: { unified: "tool-calls", raw: "tool_use" },
    },
  ];
}

function textStep(
  text: string,
  finishReason: Extract<StreamPart, { type: "finish" }>["finishReason"] = {
    unified: "stop",
    raw: "end_turn",
  },
): StreamPart[] {
  return [
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish", usage, finishReason },
  ];
}

/** Runs one turn on the sample trip with a model that answers as `answer` says. */
async function runOn(
  answer: (options: CallOptions) => StreamPart[],
  deadlineMs?: number,
) {
  const userId = crypto.randomUUID();
  await db
    .insert(users)
    .values({ id: userId, email: `${crypto.randomUUID()}@example.com` });
  const conversationId = await asViewer(db, userId, async (tx) => {
    const [{ id }] = await tx
      .select({ id: sql<string>`id` })
      .from(
        sql`public.trips_create(${JSON.stringify(sampleTrip)}::jsonb) as id`,
      );
    const conversation = await conversations.current(tx, id);
    if (!conversation) throw new Error("No conversation.");
    return conversation.id;
  });
  const turn = await runTurn({
    db,
    userId,
    askerName: "Ana",
    conversationId,
    text: "Dinner at nine?",
    deadlineMs,
    model: new MockLanguageModelV4({
      doStream: (options) =>
        Promise.resolve({
          stream: convertArrayToReadableStream(answer(options)),
        }),
    }),
    skills: () => Promise.resolve([]),
  });
  if (turn.status !== "started") throw new Error(turn.status);
  const status = await turn.finished;
  const history = await asViewer(db, userId, async (tx) =>
    conversationMessages.forModel(
      await conversationMessages.read(tx, conversationId),
    ),
  );
  return { status, history };
}

it("ends a turn of endless tool calls with an answer before its deadline", async () => {
  const { status, history } = await runOn(
    (options) =>
      options.toolChoice?.type === "none"
        ? textStep("I read the trip, and did not change it.")
        : toolStep("read_trip", {}),
    30_000,
  );

  expect(status).toBe("ok");
  expect(JSON.stringify(history.at(-1))).toContain("did not change it");
});

it("marks a denied call as an error for the model", async () => {
  let step = 0;
  const { history } = await runOn(() =>
    step++ === 0
      ? toolStep("change_trip", {
          askFirst: false,
          version: "old",
          summary: "Later dinner",
          ops: [{ op: "setEvent", id: "m0dinner", fields: { time: "21:00" } }],
        })
      : textStep("It did not work."),
  );

  const result = history.find((message) => message.role === "tool");
  expect(JSON.stringify(result?.content)).toMatch(
    /"type":"error-text","value":"Error: The trip changed since you read it/,
  );
});

it("keeps a whole refused turn out of the history, which would be refused again", async () => {
  let step = 0;
  const { status, history } = await runOn(() =>
    step++ === 0
      ? toolStep("read_trip", {})
      : textStep("I cannot", { unified: "content-filter", raw: "refusal" }),
  );

  expect(status).toBe("failed");
  expect(history).toEqual([]);
});
