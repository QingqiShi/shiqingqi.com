import type { SupportedLocale } from "@tuja/i18n/types";
import type { LanguageModel } from "ai";
import { eq } from "drizzle-orm";
import "server-only";
import { z } from "zod";
import { changeService } from "#src/assistant/agent/change-service.ts";
import { conversationMessages } from "#src/assistant/agent/conversation-messages.ts";
import type { AttachedFile } from "#src/assistant/agent/files/attached-files.ts";
import type { FileReader } from "#src/assistant/agent/files/file-agent.ts";
import { cardActions } from "#src/assistant/agent/research/card-actions.ts";
import type { Researcher } from "#src/assistant/agent/research/research-agent.ts";
import { CARD_ACTIONS } from "#src/assistant/agent/research/research-cards.ts";
import { runTurn } from "#src/assistant/agent/run-turn.ts";
import { tripView } from "#src/assistant/agent/trip-view.ts";
import { describeError } from "#src/assistant/describe-error.ts";
import { changes } from "#src/assistant/store/changes.ts";
import {
  conversations,
  type Conversation,
} from "#src/assistant/store/conversations.ts";
import { tripRole } from "#src/assistant/store/trip-role.ts";
import type {
  AssistantState,
  ConversationInfo,
  ConversationTranscript,
  StreamLine,
} from "#src/assistant/types.ts";
import { json, requireUserId } from "#src/auth/signed-in-route.ts";
import { users } from "#src/db/auth-schema.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer, type Transaction } from "#src/trips/as-viewer.ts";
import { dayNumber } from "#src/trips/day-number.ts";
import { entityId } from "#src/trips/trip-schema.ts";
import {
  conversationLifecycle,
  type ConversationResult,
} from "./conversation-lifecycle.ts";
import { makeMemoryRoutes } from "./make-memory-routes.ts";
import { readSendBody } from "./read-send-body.ts";
import { refusals } from "./refusals.ts";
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
  /** Runs a task after the response is sent and keeps the server alive until it ends, like `after`. */
  afterResponse: (task: () => Promise<unknown>) => void;
  now: () => Date;
}

const tripBody = z.strictObject({ tripId: z.uuid() });
const conversationBody = z.strictObject({ conversationId: z.uuid() });

const serverError = () =>
  new Response(null, { status: 500, headers: { "Cache-Control": "no-store" } });

function conversationInfo(conversation: Conversation): ConversationInfo {
  return {
    id: conversation.id,
    startedAt: conversation.startedAt.toISOString(),
    lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
    endedAt: conversation.endedAt?.toISOString() ?? null,
    summary: conversation.summary,
  };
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
    if (!(await tripRole.canEdit(tx, tripId))) return null;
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

async function stateAnswer(
  db: TripsDb,
  userId: string,
  result: ConversationResult,
): Promise<Response> {
  if (result.status === "busy") return refusals.busy();
  if (result.status === "not_found" || !result.conversation.tripId) {
    return refusals.notFound();
  }
  const state = await readState(db, userId, result.conversation.tripId);
  return state ? json(state) : refusals.notFound();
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
    if (result.status === "not_found") return refusals.notFound();
    if (result.status === "busy") return refusals.busy();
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
      locale,
      deadlineMs: SEND_BUDGET_MS - (performance.now() - started),
    });
    switch (turn.status) {
      case "not_found":
        return refusals.notFound();
      case "busy":
        return refusals.busy();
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
      return answer ? json(answer) : refusals.notFound();
    },
  );

  const version = route(tripBody, async (db, userId, { tripId }) => {
    const trip = await asViewer(db, userId, async (tx) =>
      (await tripRole.read(tx, tripId)) === null
        ? null
        : tripView.read(tx, tripId),
    );
    return trip
      ? json({ version: tripView.version(trip) })
      : refusals.notFound();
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
      (await tripRole.canEdit(tx, tripId))
        ? conversations.list(tx, tripId)
        : null,
    );
    if (!found) return refusals.notFound();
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
              !(await tripRole.canEdit(tx, conversation.tripId)))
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
      return found ? json(found) : refusals.notFound();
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
      return found ? json({ ok: true }) : refusals.notFound();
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
        return change?.tripId ? tripRole.canEdit(tx, change.tripId) : false;
      });
      if (!mine) return refusals.notFound();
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
        return change?.tripId ? tripRole.canEdit(tx, change.tripId) : false;
      });
      if (!mine) return refusals.notFound();
      return json(await cardActions.act(db, userId, input));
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
    ...makeMemoryRoutes(route),
  };
}
