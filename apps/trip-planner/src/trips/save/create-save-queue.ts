import {
  applyOps,
  withExpect,
  type DraftOp,
} from "#src/trips/ops/apply-ops.ts";
import { invertOps } from "#src/trips/ops/invert-ops.ts";
import type { Op } from "#src/trips/ops/op-schema.ts";
import type { Trip } from "#src/trips/types.ts";
import type { ChangeResult } from "#src/trips/write-trips.ts";
import {
  droppedByKeepTheirs,
  touchedIds,
  withUndos,
  type Batch,
} from "./dropped-by-keep-theirs.ts";
import { isAlreadyApplied } from "./is-already-applied.ts";

export type { Batch };

export type Problem =
  /** The request failed, so the change is not saved. Sending it again is safe. */
  | { kind: "failed"; batch: Batch }
  /** Someone else changed the same thing. `theirs` is the trip as the server has it. */
  | { kind: "conflict"; batch: Batch; theirs: Trip };

export interface QueueState {
  /** The trip with each change of the queue applied: what the screen shows. */
  trip: Trip;
  /** The changes that the server does not have yet, oldest first. */
  pending: readonly Batch[];
  /** Why the queue stopped. It waits for `retry`, `discard` or `keepTheirs`. */
  problem: Problem | null;
  /** Whether `undo` has a change to take back. */
  canUndo: boolean;
  /** The id of the change that `undo` takes back, as `submit` gave it, or null. */
  undoes: number | null;
  /** The trip is gone, or the user is no longer a member of it. */
  isGone: boolean;
}

export interface SaveQueueOptions {
  trip: Trip;
  /** Sends a batch to the server. It throws when the request fails. */
  send: (ops: readonly Op[]) => Promise<ChangeResult>;
  /** The newest trip on the server, or null when the user cannot read it. It throws when the request fails. */
  read: () => Promise<Trip | null>;
}

export interface SaveQueue {
  getState: () => QueueState;
  subscribe: (listener: () => void) => () => void;
  /**
   * Calls the listener each time the queue drops changes, because the
   * server denied them or they no longer apply to the newer trip.
   */
  onDropped: (listener: () => void) => () => void;
  /**
   * Shows a change at once and adds it to the queue. When the change does
   * not apply to the trip that the screen shows, `denied` is the reason, or
   * null when the thing that it changes is gone.
   */
  submit: (
    ops: readonly DraftOp[],
  ) => { ok: true; batchId: number } | { ok: false; denied: string | null };
  /**
   * Takes back the newest change that is not yet taken back. Returns
   * `taken` when the screen now shows it taken back, `asks` when the thing
   * changed after that change, so a conflict will ask the user, and `none`
   * when there is no change to take back or the trip cannot take it back.
   */
  undo: () => "taken" | "asks" | "none";
  /** Sends a failed change again. */
  retry: () => void;
  /** Ends a conflict: drops the user's change and shows the other version. */
  keepTheirs: () => void;
  /** Drops a change that failed, and each later change that then does not apply. */
  discard: () => void;
  /**
   * Reads the newest trip when no change is waiting, such as when the
   * browser comes back online, so that the next change starts from it.
   */
  sync: () => void;
}

interface UndoEntry {
  batchId: number;
  inverse: readonly DraftOp[];
  /**
   * The inverse as it goes to the server. Each `expect` is from the trip
   * right after the change, so the server takes the undo only while each
   * thing is still as the change left it. A thing that another user
   * changed after that gets a conflict, not the older version.
   */
  sent: readonly Op[];
}

const UNDO_DEPTH = 20;

/**
 * The changes of one user to one trip, in order. Each change shows on the
 * screen at once, and goes to the server only after the change before it
 * has an answer. The base is the trip from the last answer, and the screen
 * shows the base with the changes of the queue applied. A batch gets its
 * `expect` once, when the user makes the change. A newer base never
 * replaces it, because that would write over a change that the user did
 * not see. An undo gets its `expect` from the trip right after the change
 * that it takes back, for the same reason. A failed request or a conflict
 * stops the queue until the user decides.
 */
export function createSaveQueue(options: SaveQueueOptions): SaveQueue {
  const { send, read } = options;
  let base = options.trip;
  let pending: Batch[] = [];
  let sendingId: number | null = null;
  let isReading = false;
  let problem: Problem | null = null;
  let undoStack: UndoEntry[] = [];
  let isGone = false;
  let nextId = 1;
  let state: QueueState;
  const listeners = new Set<() => void>();
  const droppedListeners = new Set<() => void>();

  function reportDropped() {
    for (const listener of droppedListeners) listener();
  }

  /** Applies each batch to `from` in order, and returns the trip with the batches that applied. It stops at the first batch that does not apply. */
  function project(from: Trip, batches: readonly Batch[]) {
    let trip = from;
    const kept: Batch[] = [];
    for (const batch of batches) {
      const result = applyOps(trip, withExpect(trip, batch.ops));
      if (result.status !== "applied") break;
      trip = result.trip;
      kept.push(batch);
    }
    return { trip, kept };
  }

  function publish() {
    const { trip } = project(base, pending);
    state = {
      trip,
      pending,
      problem,
      canUndo: undoStack.length > 0,
      undoes: undoStack.at(-1)?.batchId ?? null,
      isGone,
    };
    for (const listener of listeners) listener();
  }

  /** Drops the batches that no longer apply to the base, and tells the dropped listeners. */
  function dropWhatNoLongerApplies() {
    const { kept } = project(base, pending);
    if (kept.length === pending.length) return;
    drop(pending.slice(kept.length));
    reportDropped();
  }

  /** Goes on after the base or the queue changed. */
  function resume() {
    dropWhatNoLongerApplies();
    publish();
    void pump();
  }

  /**
   * Removes batches from the queue. A change that never reached the server
   * has nothing to take back, so each undo of it is removed too: the entry
   * on the undo stack and a batch that waits in the queue.
   */
  function drop(batches: readonly Batch[]) {
    const ids = withUndos(
      pending,
      batches.map((batch) => batch.id),
    );
    pending = pending.filter((batch) => !ids.has(batch.id));
    undoStack = undoStack.filter((entry) => !ids.has(entry.batchId));
  }

  function dropHead() {
    drop(pending.slice(0, 1));
  }

  function gone() {
    isGone = true;
    if (pending.length > 0) reportDropped();
    pending = [];
    problem = null;
    undoStack = [];
  }

  async function pump() {
    if (sendingId !== null || isReading || problem !== null || isGone) return;
    const head = pending.at(0);
    if (!head) return;
    sendingId = head.id;
    publish();
    let result: ChangeResult | null = null;
    try {
      result = await send(head.sent);
    } catch {
      problem = { kind: "failed", batch: head };
    }
    switch (result?.status) {
      case "applied":
        base = result.trip;
        pending = pending.slice(1);
        dropWhatNoLongerApplies();
        break;
      case "not_found":
        gone();
        break;
      case "denied":
        dropHead();
        reportDropped();
        await refresh();
        break;
      case "conflict":
        await conflict(head);
        break;
      case undefined:
        break;
    }
    // The queue stays busy until here. A change that the user makes
    // while a read is under way must not start a second request.
    sendingId = null;
    publish();
    void pump();
  }

  /** Reads the newest trip into the base. False when the read failed. */
  async function refresh(): Promise<boolean> {
    try {
      const newest = await read();
      if (newest === null) {
        gone();
        return true;
      }
      base = newest;
      dropWhatNoLongerApplies();
      return true;
    } catch {
      return false;
    }
  }

  async function conflict(head: Batch) {
    let theirs: Trip | null;
    try {
      theirs = await read();
    } catch {
      problem = { kind: "failed", batch: head };
      return;
    }
    if (theirs === null) {
      gone();
      return;
    }
    problem = { kind: "conflict", batch: head, theirs };
  }

  /**
   * A request that threw may have reached the server. Before the batch is
   * sent again, read the trip. When the trip already holds the result of the
   * batch, the server has applied it, so it is not sent again. Otherwise it
   * is sent again as it was, so the server still detects a change that
   * someone else made to the same thing.
   */
  async function retryAfterRead() {
    const head = pending.at(0);
    if (!head) return;
    sendingId = head.id;
    publish();
    let newest: Trip | null;
    try {
      newest = await read();
    } catch {
      sendingId = null;
      problem = { kind: "failed", batch: head };
      publish();
      return;
    }
    sendingId = null;
    if (newest === null) {
      gone();
      publish();
      return;
    }
    const expected = applyOps(base, head.sent);
    if (
      expected.status === "applied" &&
      isAlreadyApplied(head.ops, expected.trip, newest)
    ) {
      pending = pending.slice(1);
    }
    base = newest;
    resume();
  }

  function retry() {
    if (problem?.kind !== "failed") return;
    problem = null;
    void retryAfterRead();
  }

  function keepTheirs() {
    if (problem?.kind !== "conflict") return;
    const things = new Set(problem.batch.touches);
    const goes = droppedByKeepTheirs(problem.theirs, pending);
    base = problem.theirs;
    problem = null;
    drop(goes);
    // The user saw the things of the conflict when they chose. A dropped
    // change to any other thing gets its own message.
    if (goes.some((batch) => batch.touches.some((id) => !things.has(id)))) {
      reportDropped();
    }
    resume();
  }

  publish();

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onDropped(listener) {
      droppedListeners.add(listener);
      return () => {
        droppedListeners.delete(listener);
      };
    },
    submit(ops) {
      if (isGone) return { ok: false, denied: null };
      const before = state.trip;
      const sent = withExpect(before, ops);
      const result = applyOps(before, sent);
      if (result.status === "denied") {
        return { ok: false, denied: result.reason };
      }
      if (result.status === "conflict") {
        return { ok: false, denied: null };
      }
      const batch: Batch = {
        id: nextId++,
        ops,
        sent,
        touches: touchedIds(ops),
      };
      pending = [...pending, batch];
      const inverse = invertOps(before, ops);
      if (inverse.length > 0) {
        undoStack = [
          ...undoStack,
          {
            batchId: batch.id,
            inverse,
            sent: withExpect(result.trip, inverse),
          },
        ].slice(-UNDO_DEPTH);
      }
      publish();
      void pump();
      return { ok: true, batchId: batch.id };
    },
    undo() {
      const entry = undoStack.at(-1);
      if (!entry) return "none";
      undoStack = undoStack.slice(0, -1);
      const last = pending.at(-1);
      if (last?.id === entry.batchId) {
        if (problem?.kind === "conflict" && problem.batch.id === last.id) {
          keepTheirs();
          return "taken";
        }
        // A change that has not left yet needs no request to take it back.
        if (sendingId !== last.id && problem?.batch.id !== last.id) {
          pending = pending.slice(0, -1);
          publish();
          return "taken";
        }
      }
      // When a thing changed after the change of the user, `applyOps` gives
      // a conflict here. The undo still goes to the server, which answers
      // with the conflict, and the user chooses a version.
      const { status } = applyOps(state.trip, entry.sent);
      if (status === "denied") {
        publish();
        return "none";
      }
      pending = [
        ...pending,
        {
          id: nextId++,
          ops: entry.inverse,
          sent: entry.sent,
          touches: touchedIds(entry.inverse),
          undoes: entry.batchId,
        },
      ];
      publish();
      // When the request of the change itself failed, that request is sent again first.
      if (problem?.kind === "failed") retry();
      else void pump();
      return status === "conflict" ? "asks" : "taken";
    },
    retry,
    keepTheirs,
    discard() {
      if (problem?.kind !== "failed") return;
      problem = null;
      dropHead();
      resume();
    },
    sync() {
      if (sendingId !== null || isReading || problem !== null || isGone) return;
      if (pending.length > 0) return;
      isReading = true;
      void refresh().then(() => {
        isReading = false;
        publish();
        void pump();
      });
    },
  };
}
