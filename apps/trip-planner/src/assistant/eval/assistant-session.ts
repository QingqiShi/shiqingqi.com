import { PGlite } from "@electric-sql/pglite";
import { getAnthropicProvider } from "@tuja/server-clients/get-anthropic-provider";
import type { ModelMessage } from "ai";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { AttachmentReaderFile } from "#src/assistant/agent/attachment-reader/attachment-reader-agent.ts";
import { conversationMessages } from "#src/assistant/agent/conversation-messages.ts";
import type { Researcher } from "#src/assistant/agent/research/research-agent.ts";
import { runTurn } from "#src/assistant/agent/run-turn.ts";
import { tripView } from "#src/assistant/agent/trip-view.ts";
import type { TurnEvent } from "#src/assistant/agent/turn-events.ts";
import { changes } from "#src/assistant/store/changes.ts";
import { conversations } from "#src/assistant/store/conversations.ts";
import { memories } from "#src/assistant/store/memories.ts";
import { users } from "#src/db/auth-schema.ts";
import { schema } from "#src/db/schema.ts";
import { TRIPS_MIGRATIONS_FOLDER } from "#src/db/trips-migrations-folder.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer } from "#src/trips/as-viewer.ts";
import sampleTrip from "#src/trips/sample-trip.json";

/**
 * The cheapest model. The evals only show that a model sees the tools and
 * the skills and can call them, not how well the assistant works.
 */
const EVAL_MODEL_ID = "claude-haiku-5-5";

/** A fixed time before the sample trip, so that "tomorrow" and a day's forecast do not depend on the day the eval runs. */
const NOW = new Date("2027-03-20T10:00:00Z");

export interface EvalToolCall {
  name: string;
  input: unknown;
  output: unknown;
}

function toolCallsOf(history: readonly ModelMessage[]): EvalToolCall[] {
  const outputs = new Map<string, unknown>();
  for (const message of history) {
    if (message.role === "user" || message.role === "system") continue;
    if (typeof message.content === "string") continue;
    for (const part of message.content) {
      if (part.type === "tool-result")
        outputs.set(part.toolCallId, part.output);
    }
  }
  return history.flatMap((message) =>
    message.role === "assistant" && typeof message.content !== "string"
      ? message.content.flatMap((part) =>
          part.type === "tool-call"
            ? [
                {
                  name: part.toolName,
                  input: part.input,
                  output: outputs.get(part.toolCallId),
                },
              ]
            : [],
        )
      : [],
  );
}

async function openDb() {
  const client = await PGlite.create();
  const db: TripsDb = drizzle({ client, schema });
  await migrate(drizzle({ client }), {
    migrationsFolder: TRIPS_MIGRATIONS_FOLDER,
  });
  return { client, db };
}

/**
 * A conversation between a user and the assistant, run on a real small model
 * against its own database. The database holds the made-up sample trip, or no
 * trip when the conversation starts one.
 */
export async function assistantSession({
  trip = "sample",
  researcher,
}: { trip?: "sample" | "none"; researcher?: Researcher } = {}) {
  const { client, db } = await openDb();
  const userId = crypto.randomUUID();
  await db.insert(users).values({ id: userId, email: "alex@example.com" });
  const conversation = await asViewer(db, userId, async (tx) => {
    if (trip === "none") return conversations.start(tx, null);
    const [{ id }] = await tx
      .select({ id: sql<string>`id` })
      .from(
        sql`public.trips_create(${JSON.stringify(sampleTrip)}::jsonb) as id`,
      );
    return conversations.current(tx, id);
  });
  if (!conversation) throw new Error("No conversation.");
  const conversationId = conversation.id;

  const readHistory = () =>
    asViewer(db, userId, async (tx) =>
      conversationMessages.forModel(
        await conversationMessages.read(tx, conversationId),
      ),
    );

  return {
    /** Sends a message and waits for the whole turn. */
    async send(
      text: string,
      attachments: readonly AttachmentReaderFile[] = [],
    ) {
      const before = (await readHistory()).length;
      const started = performance.now();
      const turn = await runTurn({
        db,
        userId,
        askerName: "alex@example.com",
        conversationId,
        text,
        attachments,
        now: NOW,
        model: getAnthropicProvider().chat(EVAL_MODEL_ID),
        researcher,
      });
      if (turn.status !== "started") {
        throw new Error(`The turn did not start: ${turn.status}`);
      }
      const events: TurnEvent[] = [];
      for await (const event of turn.events) events.push(event);
      const added = (await readHistory()).slice(before);
      return {
        status: await turn.finished,
        seconds: (performance.now() - started) / 1000,
        text: events
          .flatMap((event) => (event.type === "text" ? [event.text] : []))
          .join(""),
        events,
        toolCalls: toolCallsOf(added),
      };
    },
    async readTrip() {
      const current = await asViewer(db, userId, async (tx) => {
        const row = await conversations.get(tx, conversationId);
        return row?.tripId ? tripView.read(tx, row.tripId) : null;
      });
      if (!current) throw new Error("The conversation has no trip.");
      return current;
    },
    readChanges: () =>
      asViewer(db, userId, (tx) => changes.list(tx, conversationId)),
    readPersonalMemories: () =>
      asViewer(db, userId, (tx) => memories.list(tx, "personal")),
    readHistory,
    close: () => client.close(),
  };
}
