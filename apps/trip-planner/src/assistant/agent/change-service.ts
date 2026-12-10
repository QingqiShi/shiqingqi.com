import "server-only";
import { z } from "zod";
import { changes, type Decision } from "#src/assistant/store/changes.ts";
import { messages } from "#src/assistant/store/messages.ts";
import type { DenialReason } from "#src/assistant/types.ts";
import type { TripsDb } from "#src/db/types.ts";
import { locateAfterResponse } from "#src/places/locate-trip.ts";
import { asViewer, type Transaction } from "#src/trips/as-viewer.ts";
import { withExpect } from "#src/trips/ops/apply-ops.ts";
import { invertOps } from "#src/trips/ops/invert-ops.ts";
import { opSchema } from "#src/trips/ops/op-schema.ts";
import type { Trip } from "#src/trips/types.ts";
import { retrySaves, writeTrips } from "#src/trips/write-trips.ts";
import {
  conversationMessages,
  type ConversationEvent,
} from "./conversation-messages.ts";
import { labelledEvent } from "./plain-line.ts";
import { tripView } from "./trip-view.ts";

export type ChangeOutcome =
  /** Done. `version` is the trip's version after a change to it. */
  | { status: "done"; version?: string }
  /** The viewer has no such change, or it is in a state that does not allow this, such as a second accept. */
  | { status: "not_allowed" }
  /**
   * The trip changed, since the change was made, in something that the
   * change touches. A proposal is then denied for good; an undo can be tried
   * again.
   */
  | { status: "conflict" }
  /** The assistant is answering in that conversation. Try again when its turn ends. */
  | { status: "busy" };

/** The outcome of one step. A conflict says why an accept could not apply. */
type StepOutcome =
  | Exclude<ChangeOutcome, { status: "conflict" }>
  | { status: "conflict"; reason: DenialReason };

/** The outcome of a step, and the trip that the step saved, or null when it saved none. */
interface Applied {
  outcome: StepOutcome;
  saved: { tripId: string; trip: Trip } | null;
}

class Abort extends Error {
  readonly outcome: StepOutcome;
  constructor(outcome: StepOutcome) {
    super(outcome.status);
    this.outcome = outcome;
  }
}

function summaryOf(card: unknown): string {
  if (typeof card === "object" && card !== null && "summary" in card) {
    return String(card.summary);
  }
  return "";
}

async function addEvent(
  tx: Transaction,
  conversationId: string,
  event: ConversationEvent,
): Promise<void> {
  const added = await messages.append(tx, conversationId, null, [
    conversationMessages.eventEntry(event),
  ]);
  if (added === null) throw new Abort({ status: "busy" });
}

/**
 * Records the viewer's decision on a change, applies the ops that the
 * decision needs to the trip, and adds an event for the model, all in one
 * transaction: when any part fails, none of it is kept.
 */
async function decideAndApply(
  db: TripsDb,
  userId: string,
  changeId: string,
  decision: Decision,
  event: (version: string | undefined) => string,
  reason?: DenialReason,
): Promise<StepOutcome> {
  try {
    const { outcome, saved } = await retrySaves(() =>
      asViewer(db, userId, async (tx): Promise<Applied> => {
        const stored = await changes.get(tx, changeId);
        if (!stored) {
          return { outcome: { status: "not_allowed" }, saved: null };
        }
        const decided = await changes.decide(tx, changeId, decision);
        if (!decided) {
          return { outcome: { status: "not_allowed" }, saved: null };
        }
        const ops =
          decision === "accept"
            ? decided.ops
            : decision === "undo"
              ? decided.inverseOps
              : null;
        let version: string | undefined;
        let saved: Applied["saved"] = null;
        if (ops !== null) {
          if (!decided.tripId) throw new Abort({ status: "not_allowed" });
          const sent = z.array(opSchema).parse(ops);
          const result = await writeTrips.changeIn(tx, decided.tripId, sent);
          if (result.status === "conflict") {
            throw new Abort({ status: "conflict", reason: "trip_changed" });
          }
          if (result.status === "denied" && decision === "accept") {
            throw new Abort({ status: "conflict", reason: "no_longer_fits" });
          }
          if (result.status !== "applied") {
            throw new Abort({ status: "not_allowed" });
          }
          version = tripView.version(result.trip);
          saved = { tripId: decided.tripId, trip: result.trip };
          if (decision === "accept") {
            const inverse = invertOps(result.before, sent);
            const set = await changes.setResult(
              tx,
              changeId,
              result.revision,
              inverse.length > 0 ? withExpect(result.trip, inverse) : null,
            );
            if (!set) throw new Abort({ status: "not_allowed" });
          }
        }
        await addEvent(tx, stored.conversationId, {
          type: "change",
          changeId,
          decision:
            decision === "accept"
              ? "accepted"
              : decision === "skip"
                ? "skipped"
                : decision === "undo"
                  ? "undone"
                  : "denied",
          ...(reason !== undefined && { reason }),
          text: labelledEvent(event(version), summaryOf(stored.card)),
        });
        return {
          outcome: {
            status: "done",
            ...(version !== undefined && { version }),
          },
          saved,
        };
      }),
    );
    if (saved) locateAfterResponse(db, userId, saved.tripId, saved.trip);
    return outcome;
  } catch (error) {
    if (error instanceof Abort) return error.outcome;
    throw error;
  }
}

/**
 * Saves a proposal that the viewer accepts, as the viewer. It applies only
 * the ops that the server stored for the proposal. A second accept does
 * nothing. When the trip has changed in something that the proposal touches,
 * the proposal is denied, and the model reads that it could not be applied.
 */
async function acceptProposal(
  db: TripsDb,
  userId: string,
  changeId: string,
): Promise<ChangeOutcome> {
  const outcome = await decideAndApply(
    db,
    userId,
    changeId,
    "accept",
    (version) =>
      `The user accepted proposal ${changeId}, and it is saved. The trip is now version ${version ?? "unknown"}.`,
  );
  if (outcome.status !== "conflict") return outcome;
  const denied = await decideAndApply(
    db,
    userId,
    changeId,
    "deny",
    () =>
      outcome.reason === "trip_changed"
        ? `Proposal ${changeId} could not be saved, because the trip changed since then in something that the proposal changes. Nothing changed.`
        : `Proposal ${changeId} could not be saved, because its changes no longer apply to the trip as it is now. Nothing changed.`,
    outcome.reason,
  );
  return denied.status === "done" ? { status: "conflict" } : plain(denied);
}

function plain(outcome: StepOutcome): ChangeOutcome {
  return outcome.status === "conflict" ? { status: "conflict" } : outcome;
}

/** Puts a proposal or a card of the viewer aside, with no change to the trip. */
async function skipProposal(
  db: TripsDb,
  userId: string,
  changeId: string,
): Promise<ChangeOutcome> {
  return plain(
    await decideAndApply(
      db,
      userId,
      changeId,
      "skip",
      () => `The user skipped proposal ${changeId}. Nothing changed.`,
    ),
  );
}

/**
 * Undoes a change that the assistant saved or a proposal that the viewer
 * accepted, by applying the inverse ops that the server stored. When
 * something that the change touches has changed since, the undo does
 * nothing and can be tried again later.
 */
async function undoChange(
  db: TripsDb,
  userId: string,
  changeId: string,
): Promise<ChangeOutcome> {
  return plain(
    await decideAndApply(
      db,
      userId,
      changeId,
      "undo",
      (version) =>
        `The user undid change ${changeId}. The trip is now version ${version ?? "unknown"}.`,
    ),
  );
}

/**
 * What the user does with a change of the assistant: accept or skip a
 * proposal, undo a saved change. Each runs as the user and adds an event
 * to the conversation, which the model reads in the next turn.
 */
export const changeService = {
  accept: acceptProposal,
  skip: skipProposal,
  undo: undoChange,
};
