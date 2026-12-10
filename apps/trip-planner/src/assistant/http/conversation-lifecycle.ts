import type { LanguageModel } from "ai";
import "server-only";
import {
  conversations,
  type Conversation,
} from "#src/assistant/store/conversations.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer, type Transaction } from "#src/trips/as-viewer.ts";
import { conversationSummary } from "./conversation-summary.ts";

/** After this long with no message, the next message starts a new conversation. */
export const CONVERSATION_IDLE_MS = 4 * 60 * 60 * 1000;
const RECENT_CONVERSATIONS = 50;

export type ConversationResult =
  | { status: "ok"; conversation: Conversation }
  /** The user cannot change the trip, or has no such conversation. */
  | { status: "not_found" }
  /** A turn of the user runs in this trip. */
  | { status: "busy" };

/**
 * When the open conversation was last active: the time of its last message,
 * or the time when the user switched to it from another conversation.
 * Reopening ends the conversation that was open, so its end time is the time
 * of the switch. A reopened old conversation therefore counts as fresh.
 */
function lastActive(open: Conversation, all: readonly Conversation[]): number {
  return Math.max(
    open.lastMessageAt?.getTime() ?? open.startedAt.getTime(),
    ...all.map((each) => each.endedAt?.getTime() ?? 0),
  );
}

/**
 * Ends `open` with its summary and starts a new conversation, unless another
 * request did so first: then that request's conversation is the answer.
 */
async function replace(
  db: TripsDb,
  userId: string,
  tripId: string,
  open: Conversation,
  model: LanguageModel | null,
): Promise<ConversationResult> {
  await conversationSummary.write(db, userId, open, model);
  return asViewer(db, userId, async (tx) => {
    const current = await conversations.current(tx, tripId);
    if (!current) return { status: "not_found" } as const;
    if (current.id !== open.id) return { status: "ok", conversation: current };
    if (current.runningTurnId) return { status: "busy" } as const;
    const started = await conversations.start(tx, tripId);
    return started
      ? { status: "ok", conversation: started }
      : ({ status: "not_found" } as const);
  });
}

/**
 * The conversation that a new message of the user goes to: the open one, or,
 * when the open one has had no activity for `CONVERSATION_IDLE_MS`, a new one,
 * started after the summary of the old one is written.
 */
async function forMessage(
  db: TripsDb,
  userId: string,
  tripId: string,
  now: Date,
  model: LanguageModel | null,
): Promise<ConversationResult> {
  const found = await asViewer(db, userId, async (tx) => {
    const open = await conversations.current(tx, tripId);
    if (!open) return null;
    const all = await conversations.list(tx, tripId, RECENT_CONVERSATIONS);
    return { open, all };
  });
  if (!found) return { status: "not_found" };
  const { open, all } = found;
  const stale =
    open.lastMessageAt !== null &&
    open.runningTurnId === null &&
    now.getTime() - lastActive(open, all) >= CONVERSATION_IDLE_MS;
  if (!stale) return { status: "ok", conversation: open };
  return replace(db, userId, tripId, open, model);
}

/** Ends the open conversation and writes its summary, then starts a new one. An open conversation with no messages is kept as it is. */
async function startNew(
  db: TripsDb,
  userId: string,
  tripId: string,
  model: LanguageModel | null,
): Promise<ConversationResult> {
  const open = await asViewer(db, userId, (tx) =>
    conversations.current(tx, tripId),
  );
  if (!open) return { status: "not_found" };
  if (open.runningTurnId) return { status: "busy" };
  if (open.lastMessageAt === null) return { status: "ok", conversation: open };
  return replace(db, userId, tripId, open, model);
}

/** Reopens an earlier conversation; the open one ends, and its summary is written. */
async function reopen(
  db: TripsDb,
  userId: string,
  conversationId: string,
  model: LanguageModel | null,
): Promise<ConversationResult> {
  const found = await asViewer(db, userId, async (tx) => {
    const conversation = await conversations.get(tx, conversationId);
    if (!conversation?.tripId) return null;
    const open = (await conversations.list(tx, conversation.tripId)).find(
      (each) => each.endedAt === null,
    );
    return { conversation, open };
  });
  if (!found) return { status: "not_found" };
  const { conversation, open } = found;
  if (open?.id === conversation.id) return { status: "ok", conversation };
  if (open?.runningTurnId) return { status: "busy" };
  if (open) await conversationSummary.write(db, userId, open, model);
  return asViewer(db, userId, async (tx) => {
    const reopened = await conversations.reopen(tx, conversationId);
    const now = reopened ? await conversations.get(tx, conversationId) : null;
    return now ? { status: "ok", conversation: now } : { status: "not_found" };
  });
}

/** Whether a conversation that starts a new trip is still the one to go on with. */
function isFresh(open: Conversation, now: Date): boolean {
  return (
    open.runningTurnId !== null ||
    now.getTime() - (open.lastMessageAt ?? open.startedAt).getTime() <
      CONVERSATION_IDLE_MS
  );
}

/**
 * The user's open conversation that starts a new trip, if it was active in
 * the last `CONVERSATION_IDLE_MS`. It creates none. Only the newest open one
 * counts.
 */
async function openForNewTrip(
  tx: Transaction,
  now: Date,
): Promise<Conversation | null> {
  const open = (await conversations.list(tx, null, RECENT_CONVERSATIONS)).find(
    (each) => each.endedAt === null,
  );
  return open && isFresh(open, now) ? open : null;
}

/**
 * The conversation that a message on New trip goes to: the fresh open one,
 * or a new one. Open conversations that are no longer fresh are ended without
 * a summary, because no trip would use it.
 */
async function forNewTrip(
  db: TripsDb,
  userId: string,
  now: Date,
): Promise<ConversationResult> {
  return asViewer(db, userId, async (tx) => {
    const fresh = await openForNewTrip(tx, now);
    if (fresh) return { status: "ok", conversation: fresh } as const;
    for (const each of await conversations.list(
      tx,
      null,
      RECENT_CONVERSATIONS,
    )) {
      if (each.endedAt === null && each.runningTurnId === null) {
        await conversations.end(tx, each.id);
      }
    }
    const started = await conversations.start(tx, null);
    return started
      ? ({ status: "ok", conversation: started } as const)
      : ({ status: "not_found" } as const);
  });
}

/** The user's conversations of the assistant in a trip, and when one ends and the next starts. */
export const conversationLifecycle = {
  forMessage,
  startNew,
  reopen,
  forNewTrip,
  openForNewTrip,
};
