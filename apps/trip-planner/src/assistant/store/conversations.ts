import { and, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import "server-only";
import { assistantConversations } from "#src/db/schema.ts";
import type { Transaction } from "#src/trips/as-viewer.ts";
import { callFunction } from "./call-function.ts";

export interface Conversation {
  id: string;
  tripId: string | null;
  startedAt: Date;
  /** Null until the first model message. */
  lastMessageAt: Date | null;
  /** Null while the conversation is open. */
  endedAt: Date | null;
  summary: string | null;
  summaryAt: Date | null;
  /** The turn that holds the conversation now. */
  runningTurnId: string | null;
}

const conversationColumns = {
  id: assistantConversations.id,
  tripId: assistantConversations.tripId,
  startedAt: assistantConversations.startedAt,
  lastMessageAt: assistantConversations.lastMessageAt,
  endedAt: assistantConversations.endedAt,
  summary: assistantConversations.summary,
  summaryAt: assistantConversations.summaryAt,
  runningTurnId: sql<
    string | null
  >`case when ${assistantConversations.turnExpiresAt} > pg_catalog.clock_timestamp() then ${assistantConversations.turnId} end`,
};

async function get(
  tx: Transaction,
  conversationId: string,
): Promise<Conversation | null> {
  const rows = await tx
    .select(conversationColumns)
    .from(assistantConversations)
    .where(
      and(
        eq(assistantConversations.id, conversationId),
        eq(assistantConversations.userId, sql`public.trips_viewer_id()`),
      ),
    );
  return rows.at(0) ?? null;
}

async function conversationFrom(tx: Transaction, id: string | null) {
  return id === null ? null : get(tx, id);
}

/**
 * Gets the viewer's open conversation in the trip, and creates one when there
 * is none. The caller checks `lastMessageAt` to decide whether it is too old,
 * and then calls `start`. Null when the viewer cannot change the trip.
 */
async function current(
  tx: Transaction,
  tripId: string,
): Promise<Conversation | null> {
  const id = await callFunction<string | null>(
    tx,
    sql`public.assistant_current_conversation(${tripId}::uuid)`,
  );
  return conversationFrom(tx, id);
}

/**
 * Ends the viewer's open conversation in the trip and starts a new one. With a
 * null trip, starts a conversation for a trip that does not exist yet. Null
 * when the viewer cannot change the trip.
 */
async function start(
  tx: Transaction,
  tripId: string | null,
): Promise<Conversation | null> {
  const id = await callFunction<string | null>(
    tx,
    sql`public.assistant_start_conversation(${tripId}::uuid)`,
  );
  return conversationFrom(tx, id);
}

/** False when the conversation is not the viewer's or is not open. */
function end(tx: Transaction, conversationId: string): Promise<boolean> {
  return callFunction(
    tx,
    sql`public.assistant_end_conversation(${conversationId}::uuid)`,
  );
}

/**
 * Reopens an ended conversation, and ends the conversation that was open in
 * its trip. The reopened conversation keeps its summary until `saveSummary`
 * replaces it.
 */
function reopen(tx: Transaction, conversationId: string): Promise<boolean> {
  return callFunction(
    tx,
    sql`public.assistant_reopen_conversation(${conversationId}::uuid)`,
  );
}

/** Writes the summary of a conversation, replacing any earlier one. At most 8000 characters. */
function saveSummary(
  tx: Transaction,
  conversationId: string,
  summary: string,
): Promise<boolean> {
  return callFunction(
    tx,
    sql`public.assistant_save_summary(${conversationId}::uuid, ${summary})`,
  );
}

/**
 * The viewer's conversations in a trip, or with a null trip the conversations
 * that have no trip yet, the newest first.
 */
function list(
  tx: Transaction,
  tripId: string | null,
  limit = 50,
): Promise<Conversation[]> {
  return tx
    .select(conversationColumns)
    .from(assistantConversations)
    .where(
      and(
        eq(assistantConversations.userId, sql`public.trips_viewer_id()`),
        tripId === null
          ? isNull(assistantConversations.tripId)
          : eq(assistantConversations.tripId, tripId),
      ),
    )
    .orderBy(desc(assistantConversations.startedAt))
    .limit(limit);
}

/**
 * Starts a turn of the viewer in an open conversation, for `seconds` (1 to
 * 3600), and returns the turn's id. Null while another turn of the viewer in
 * the same trip is running. A turn that is not released ends by itself when
 * `seconds` have passed, so pass a little more than the longest turn.
 */
function takeTurn(
  tx: Transaction,
  conversationId: string,
  seconds: number,
): Promise<string | null> {
  return callFunction(
    tx,
    sql`public.assistant_take_turn(${conversationId}::uuid, ${Math.round(seconds)}::integer)`,
  );
}

function releaseTurn(
  tx: Transaction,
  conversationId: string,
  turnId: string,
): Promise<boolean> {
  return callFunction(
    tx,
    sql`public.assistant_release_turn(${conversationId}::uuid, ${turnId}::uuid)`,
  );
}

/** Asks a turn that runs in the viewer's conversation to stop. False when that turn does not run there. */
function stopTurn(
  tx: Transaction,
  conversationId: string,
  turnId: string,
): Promise<boolean> {
  return callFunction(
    tx,
    sql`public.assistant_stop_turn(${conversationId}::uuid, ${turnId}::uuid)`,
  );
}

/** Whether the viewer stopped the turn, or another turn took its conversation. */
async function turnStopped(
  tx: Transaction,
  conversationId: string,
  turnId: string,
): Promise<boolean> {
  const rows = await tx
    .select({ id: assistantConversations.id })
    .from(assistantConversations)
    .where(
      and(
        eq(assistantConversations.id, conversationId),
        eq(assistantConversations.userId, sql`public.trips_viewer_id()`),
        or(
          eq(assistantConversations.stoppedTurnId, turnId),
          ne(assistantConversations.turnId, turnId),
        ),
      ),
    );
  return rows.length > 0;
}

/**
 * Moves a conversation that has no trip, with its changes, into the trip that
 * it created, as the viewer's open conversation there.
 */
function attach(
  tx: Transaction,
  conversationId: string,
  tripId: string,
): Promise<boolean> {
  return callFunction(
    tx,
    sql`public.assistant_attach_conversation(${conversationId}::uuid, ${tripId}::uuid)`,
  );
}

/**
 * The viewer's conversations. Each function takes a transaction from
 * `asViewer`, so that the caller can run it together with other writes, such
 * as saving the trip. Row-level security and the functions in
 * `drizzle/0009_assistant.sql` and `drizzle/0011_assistant_stop.sql` limit
 * it to the viewer's own rows.
 */
export const conversations = {
  get,
  current,
  start,
  end,
  reopen,
  saveSummary,
  list,
  takeTurn,
  releaseTurn,
  stopTurn,
  turnStopped,
  attach,
};
