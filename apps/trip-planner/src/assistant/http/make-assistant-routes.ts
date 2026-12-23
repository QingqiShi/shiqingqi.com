import type { SupportedLocale } from "@tuja/i18n/types";
import type { LanguageModel } from "ai";
import { and, eq, sql } from "drizzle-orm";
import "server-only";
import { z } from "zod";
import { changeService } from "#src/assistant/agent/change-service.ts";
import { conversationMessages } from "#src/assistant/agent/conversation-messages.ts";
import type { AttachedFile } from "#src/assistant/agent/files/attached-files.ts";
import type { FileReader } from "#src/assistant/agent/files/file-agent.ts";
import { MAX_MEMORY_FILE_CHARS } from "#src/assistant/agent/memory-tool.ts";
import { cardActions } from "#src/assistant/agent/research/card-actions.ts";
import type { Researcher } from "#src/assistant/agent/research/research-agent.ts";
import { CARD_ACTIONS } from "#src/assistant/agent/research/research-cards.ts";
import { runTurn } from "#src/assistant/agent/run-turn.ts";
import { tripView } from "#src/assistant/agent/trip-view.ts";
import { describeError } from "#src/assistant/describe-error.ts";
import type { TripSkill } from "#src/assistant/skills/get-trip-skills.ts";
import { changes } from "#src/assistant/store/changes.ts";
import {
  conversations,
  type Conversation,
} from "#src/assistant/store/conversations.ts";
import {
  memories,
  type Memory,
  type MemoryScope,
} from "#src/assistant/store/memories.ts";
import { messages } from "#src/assistant/store/messages.ts";
import type {
  AssistantState,
  MemoryFile,
  MemoryLists,
  ConversationInfo,
  ConversationTranscript,
  StreamLine,
} from "#src/assistant/types.ts";
import { json, requireUserId } from "#src/auth/signed-in-route.ts";
import { users } from "#src/db/auth-schema.ts";
import { tripMembers } from "#src/db/schema.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer, type Transaction } from "#src/trips/as-viewer.ts";
import { canEditTrip } from "#src/trips/can-edit-trip.ts";
import { dayNumber } from "#src/trips/day-number.ts";
import { entityId } from "#src/trips/trip-schema.ts";
import {
  conversationLifecycle,
  type ConversationResult,
} from "./conversation-lifecycle.ts";
import { readSendBody } from "./read-send-body.ts";
import { transcript } from "./transcript.ts";

/** The most time that a turn and the summary before it may take together: under the send route's `maxDuration` of 300 s. */
const SEND_BUDGET_MS = 280_000;

export interface AssistantRouteDeps {
  getDb: () => TripsDb;
  /** The model of conversation summaries, or null when none is set up. */
  summaryModel: () => LanguageModel | null;
  /** The model for turns; undefined for the assistant's default model. */
  turnModel: () => LanguageModel | undefined;
  /** The research sub-agent for turns; undefined for the assistant's default one. */
  researcher?: () => Researcher | undefined;
  /** The reading sub-agent for files; undefined for the assistant's default one. */
  fileReader?: () => FileReader | undefined;
  /** The skills for turns; undefined for the app's trip skills. */
  skills?: () => Promise<readonly TripSkill[]>;
  /** Runs a task after the response is sent and keeps the server alive until it ends, like `after`. */
  afterResponse: (task: () => Promise<unknown>) => void;
  now: () => Date;
}

const tripBody = z.strictObject({ tripId: z.uuid() });
const conversationBody = z.strictObject({ conversationId: z.uuid() });
const scopeName = z.enum(["trip", "personal"]);
const memoryPath = z.string().min(1).max(200);

const notFound = () => json({ error: "not_found" }, 404);
const busy = () => json({ error: "busy" }, 409);
const serverError = () =>
  new Response(null, { status: 500, headers: { "Cache-Control": "no-store" } });

async function roleIn(tx: Transaction, tripId: string) {
  const rows = await tx
    .select({ role: tripMembers.role })
    .from(tripMembers)
    .where(
      and(
        eq(tripMembers.tripId, tripId),
        eq(tripMembers.userId, sql`public.trips_viewer_id()`),
      ),
    );
  return rows.at(0)?.role ?? null;
}

async function canEditIn(tx: Transaction, tripId: string) {
  const role = await roleIn(tx, tripId);
  return role !== null && canEditTrip(role);
}

function conversationInfo(conversation: Conversation): ConversationInfo {
  return {
    id: conversation.id,
    startedAt: conversation.startedAt.toISOString(),
    lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
    endedAt: conversation.endedAt?.toISOString() ?? null,
    summary: conversation.summary,
  };
}

function memoryFile(memory: Memory): MemoryFile {
  return { ...memory, updatedAt: memory.updatedAt.toISOString() };
}

async function transcriptOf(tx: Transaction, conversationId: string) {
  const [entries, changeRows] = await Promise.all([
    conversationMessages.read(tx, conversationId),
    changes.list(tx, conversationId),
  ]);
  return {
    transcript: transcript.build(entries, changeRows),
    links: transcript.links(changeRows),
  };
}

/** The user's open conversation in a trip, read without creating one. Null when the user cannot change the trip. */
function readState(
  db: TripsDb,
  userId: string,
  tripId: string,
): Promise<AssistantState | null> {
  return asViewer(db, userId, async (tx) => {
    if (!(await canEditIn(tx, tripId))) return null;
    const trip = await tripView.read(tx, tripId);
    if (!trip) return null;
    const open = (await conversations.list(tx, tripId)).find(
      (each) => each.endedAt === null,
    );
    const shown = open
      ? await transcriptOf(tx, open.id)
      : { transcript: [], links: [] };
    return {
      conversation: open ? conversationInfo(open) : null,
      ...shown,
      runningTurnId: open?.runningTurnId ?? null,
      version: tripView.version(trip),
      days: trip.days.map((day, index) => ({
        id: day.id,
        number: dayNumber(trip, index),
        date: day.date,
      })),
    };
  });
}

/** The user's open conversation that starts a new trip, read without creating one. */
function readNewTripState(
  db: TripsDb,
  userId: string,
  now: Date,
): Promise<AssistantState> {
  return asViewer(db, userId, async (tx) => {
    const open = await conversationLifecycle.openForNewTrip(tx, now);
    const shown = open
      ? await transcriptOf(tx, open.id)
      : { transcript: [], links: [] };
    return {
      conversation: open ? conversationInfo(open) : null,
      ...shown,
      runningTurnId: open?.runningTurnId ?? null,
      version: null,
      days: [],
    };
  });
}

class TurnRunning extends Error {}

/** Runs `write` and returns its result. Returns `busy` when a turn holds the conversation, and then nothing that `write` did is kept. */
async function whileNoTurn<T>(write: () => Promise<T>): Promise<T | "busy"> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof TurnRunning) return "busy";
    throw error;
  }
}

const MEMORY_DIRECTORIES = {
  trip: "/memories/trip",
  personal: "/memories/me",
} as const;

/**
 * Adds a message to the user's open conversation in the trip that tells the
 * model the user changed or deleted a memory file, so that the model does not
 * write the same content again from earlier in the conversation. A memory
 * path has no `<` or `>`.
 */
async function tellAssistant(
  tx: Transaction,
  tripId: string,
  scope: "trip" | "personal",
  path: string,
  action: "changed" | "deleted",
): Promise<void> {
  const open = (await conversations.list(tx, tripId)).find(
    (each) => each.endedAt === null,
  );
  if (!open) return;
  const file = `${MEMORY_DIRECTORIES[scope]}/${path}`;
  const text =
    action === "deleted"
      ? `The user deleted the memory file ${file} themselves, in the memory panel. Do not write it or what it said again, unless the user asks for that.`
      : `The user changed the memory file ${file} themselves, in the memory panel. What it says now is what they want: do not write back what they took out, unless the user asks for that.`;
  const added = await messages.append(tx, open.id, null, [
    conversationMessages.eventEntry({
      type: "memory",
      scope,
      path,
      action,
      text,
    }),
  ]);
  if (added === null) throw new TurnRunning();
}

async function stateAnswer(
  db: TripsDb,
  userId: string,
  result: ConversationResult,
): Promise<Response> {
  if (result.status === "busy") return busy();
  if (result.status === "not_found" || !result.conversation.tripId) {
    return notFound();
  }
  const state = await readState(db, userId, result.conversation.tripId);
  return state ? json(state) : notFound();
}

function ndjson(lines: AsyncIterable<StreamLine>): Response {
  const iterator = lines[Symbol.asyncIterator]();
  const encoder = new TextEncoder();
  // When the browser disconnects, only the reading of the stream stops: the turn goes on.
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done) {
        controller.close();
      } else {
        controller.enqueue(encoder.encode(`${JSON.stringify(next.value)}\n`));
      }
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * The HTTP routes of the trip assistant, for a signed-in member who can
 * change the trip. A conversation, change or memory that belongs to another
 * user gets a 404, as if it did not exist.
 */
export function makeAssistantRoutes(deps: AssistantRouteDeps) {
  function route<T>(
    schema: z.ZodType<T>,
    run: (db: TripsDb, userId: string, body: T) => Promise<Response>,
  ) {
    return async (request: Request): Promise<Response> => {
      try {
        const db = deps.getDb();
        const userId = await requireUserId(request, db);
        if (typeof userId !== "string") return userId;
        const body = schema.safeParse(await request.json().catch(() => null));
        if (!body.success) return json({ error: "invalid_body" }, 400);
        return await run(db, userId, body.data);
      } catch (error) {
        console.error("An assistant route failed:", describeError(error));
        return serverError();
      }
    };
  }

  const send = async (request: Request): Promise<Response> => {
    try {
      const db = deps.getDb();
      const userId = await requireUserId(request, db);
      if (typeof userId !== "string") return userId;
      const body = await readSendBody(request);
      if (!body.ok) {
        return json(
          { error: body.error },
          body.error === "attachment_too_large" ? 413 : 400,
        );
      }
      if (body.text.trim() === "" && body.files.length === 0) {
        return json({ error: "invalid_body" }, 400);
      }
      return await sendMessage(db, userId, body);
    } catch (error) {
      console.error("An assistant route failed:", describeError(error));
      return serverError();
    }
  };

  async function sendMessage(
    db: TripsDb,
    userId: string,
    {
      tripId,
      text,
      files,
      locale,
    }: {
      tripId: string | null;
      text: string;
      files: AttachedFile[];
      locale?: SupportedLocale;
    },
  ): Promise<Response> {
    const started = performance.now();
    const result =
      tripId === null
        ? await conversationLifecycle.forNewTrip(db, userId, deps.now())
        : await conversationLifecycle.forMessage(
            db,
            userId,
            tripId,
            deps.now(),
            deps.summaryModel(),
          );
    if (result.status === "not_found") return notFound();
    if (result.status === "busy") return busy();
    const asker = (
      await db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, userId))
    ).at(0);
    const turn = await runTurn({
      db,
      userId,
      askerName: asker?.email ?? "a member",
      conversationId: result.conversation.id,
      text,
      attachments: files,
      model: deps.turnModel(),
      researcher: deps.researcher?.(),
      fileReader: deps.fileReader?.(),
      skills: deps.skills,
      locale,
      deadlineMs: SEND_BUDGET_MS - (performance.now() - started),
    });
    switch (turn.status) {
      case "not_found":
        return notFound();
      case "busy":
        return busy();
      case "too_long":
        return json({ error: "too_long" }, 400);
      case "too_many_attachments":
      case "attachment_type":
      case "attachment_unreadable":
        return json({ error: turn.status }, 400);
      case "attachment_too_large":
        return json({ error: turn.status }, 413);
      case "failed":
        return serverError();
    }
    deps.afterResponse(() => turn.finished);
    const conversationId = result.conversation.id;
    return ndjson(
      (async function* (): AsyncGenerator<StreamLine> {
        yield { type: "started", conversationId, turnId: turn.turnId };
        yield* turn.events;
      })(),
    );
  }

  const state = route(
    z.strictObject({ tripId: z.uuid().nullable() }),
    async (db, userId, { tripId }) => {
      const answer =
        tripId === null
          ? await readNewTripState(db, userId, deps.now())
          : await readState(db, userId, tripId);
      return answer ? json(answer) : notFound();
    },
  );

  const version = route(tripBody, async (db, userId, { tripId }) => {
    const trip = await asViewer(db, userId, async (tx) =>
      (await roleIn(tx, tripId)) === null ? null : tripView.read(tx, tripId),
    );
    return trip ? json({ version: tripView.version(trip) }) : notFound();
  });

  const startNew = route(tripBody, async (db, userId, { tripId }) =>
    stateAnswer(
      db,
      userId,
      await conversationLifecycle.startNew(
        db,
        userId,
        tripId,
        deps.summaryModel(),
      ),
    ),
  );

  const list = route(tripBody, async (db, userId, { tripId }) => {
    const found = await asViewer(db, userId, async (tx) =>
      (await canEditIn(tx, tripId)) ? conversations.list(tx, tripId) : null,
    );
    if (!found) return notFound();
    return json({
      conversations: found
        .filter((each) => each.lastMessageAt !== null)
        .map(conversationInfo),
    });
  });

  const read = route(
    conversationBody,
    async (db, userId, { conversationId }) => {
      const found = await asViewer(
        db,
        userId,
        async (tx): Promise<ConversationTranscript | null> => {
          const conversation = await conversations.get(tx, conversationId);
          if (
            !conversation ||
            (conversation.tripId !== null &&
              !(await canEditIn(tx, conversation.tripId)))
          ) {
            return null;
          }
          return {
            conversation: conversationInfo(conversation),
            ...(await transcriptOf(tx, conversation.id)),
            runningTurnId: conversation.runningTurnId,
          };
        },
      );
      return found ? json(found) : notFound();
    },
  );

  const stop = route(
    z.strictObject({ conversationId: z.uuid(), turnId: z.uuid() }),
    async (db, userId, { conversationId, turnId }) => {
      const found = await asViewer(db, userId, async (tx) => {
        if (!(await conversations.get(tx, conversationId))) return false;
        await conversations.stopTurn(tx, conversationId, turnId);
        return true;
      });
      return found ? json({ ok: true }) : notFound();
    },
  );

  const reopen = route(
    conversationBody,
    async (db, userId, { conversationId }) =>
      stateAnswer(
        db,
        userId,
        await conversationLifecycle.reopen(
          db,
          userId,
          conversationId,
          deps.summaryModel(),
        ),
      ),
  );

  const decide = route(
    z.strictObject({
      changeId: z.uuid(),
      decision: z.enum(["accept", "skip", "undo"]),
    }),
    async (db, userId, { changeId, decision }) => {
      const mine = await asViewer(db, userId, async (tx) => {
        const change = await changes.get(tx, changeId);
        return change?.tripId ? canEditIn(tx, change.tripId) : false;
      });
      if (!mine) return notFound();
      return json(await changeService[decision](db, userId, changeId));
    },
  );

  const cardAction = route(
    z.strictObject({
      changeId: z.uuid(),
      itemId: z.string().min(1).max(40),
      action: z.enum(CARD_ACTIONS),
      dayId: entityId,
    }),
    async (db, userId, input) => {
      const mine = await asViewer(db, userId, async (tx) => {
        const change = await changes.get(tx, input.changeId);
        return change?.tripId ? canEditIn(tx, change.tripId) : false;
      });
      if (!mine) return notFound();
      return json(await cardActions.act(db, userId, input));
    },
  );

  function scopeOf(name: "trip" | "personal", tripId: string): MemoryScope {
    return name === "trip" ? { tripId } : "personal";
  }

  const memoryList = route(tripBody, async (db, userId, { tripId }) => {
    const found = await asViewer(
      db,
      userId,
      async (tx): Promise<MemoryLists | null> => {
        if ((await roleIn(tx, tripId)) === null) return null;
        const [trip, personal] = await Promise.all([
          memories.list(tx, { tripId }),
          memories.list(tx, "personal"),
        ]);
        return {
          trip: trip.map(memoryFile),
          personal: personal.map(memoryFile),
        };
      },
    );
    return found ? json(found) : notFound();
  });

  const memoryWrite = route(
    z.strictObject({
      tripId: z.uuid(),
      scope: scopeName,
      path: memoryPath,
      content: z.string().max(MAX_MEMORY_FILE_CHARS),
    }),
    async (db, userId, { tripId, scope, path, content }) => {
      const result = await whileNoTurn(() =>
        asViewer(db, userId, async (tx) => {
          if (!(await canEditIn(tx, tripId))) return "forbidden";
          const memoryScope = scopeOf(scope, tripId);
          const before = await memories.read(tx, memoryScope, path);
          const written = await memories.write(tx, memoryScope, path, content);
          if (written === "written" && before && before.content !== content) {
            await tellAssistant(tx, tripId, scope, path, "changed");
          }
          return written;
        }),
      );
      if (result === "busy") return busy();
      if (result === "written") return json({ ok: true });
      if (result === "forbidden") return notFound();
      return json({ error: result }, 422);
    },
  );

  const memoryDelete = route(
    z.strictObject({ tripId: z.uuid(), scope: scopeName, path: memoryPath }),
    async (db, userId, { tripId, scope, path }) => {
      const deleted = await whileNoTurn(() =>
        asViewer(db, userId, async (tx) => {
          if (!(await canEditIn(tx, tripId))) return false;
          const memoryScope = scopeOf(scope, tripId);
          // The store deletes a whole directory by its prefix. The panel deletes one file, so the file must exist.
          if (!(await memories.read(tx, memoryScope, path))) return false;
          const removed = (await memories.remove(tx, memoryScope, path)) ?? 0;
          if (removed === 0) return false;
          await tellAssistant(tx, tripId, scope, path, "deleted");
          return true;
        }),
      );
      if (deleted === "busy") return busy();
      return deleted ? json({ ok: true }) : notFound();
    },
  );

  return {
    send,
    state,
    version,
    startNew,
    list,
    read,
    stop,
    reopen,
    decide,
    cardAction,
    memoryList,
    memoryWrite,
    memoryDelete,
  };
}
