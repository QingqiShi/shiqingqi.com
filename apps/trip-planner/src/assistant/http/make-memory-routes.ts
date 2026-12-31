import "server-only";
import { z } from "zod";
import { conversationMessages } from "#src/assistant/agent/conversation-messages.ts";
import { MAX_MEMORY_FILE_CHARS } from "#src/assistant/agent/memory-tool.ts";
import { conversations } from "#src/assistant/store/conversations.ts";
import {
  memories,
  type Memory,
  type MemoryScope,
} from "#src/assistant/store/memories.ts";
import { messages } from "#src/assistant/store/messages.ts";
import { tripRole } from "#src/assistant/store/trip-role.ts";
import type { MemoryFile, MemoryLists } from "#src/assistant/types.ts";
import { json } from "#src/auth/signed-in-route.ts";
import type { TripsDb } from "#src/db/types.ts";
import { asViewer, type Transaction } from "#src/trips/as-viewer.ts";
import { refusals } from "./refusals.ts";

const tripBody = z.strictObject({ tripId: z.uuid() });
const scopeName = z.enum(["trip", "personal"]);
const memoryPath = z.string().min(1).max(200);

function memoryFile(memory: Memory): MemoryFile {
  return { ...memory, updatedAt: memory.updatedAt.toISOString() };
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
 * model the user changed, deleted or restored a memory file, so that the model
 * does not undo that from what is earlier in the conversation. A memory
 * path has no `<` or `>`.
 */
async function tellAssistant(
  tx: Transaction,
  tripId: string,
  scope: "trip" | "personal",
  path: string,
  action: "changed" | "deleted" | "restored",
): Promise<void> {
  const open = (await conversations.list(tx, tripId)).find(
    (each) => each.endedAt === null,
  );
  if (!open) return;
  const file = `${MEMORY_DIRECTORIES[scope]}/${path}`;
  const text = {
    changed: `The user changed the memory file ${file} themselves, in the memory panel. What it says now is what they want: do not write back what they took out, unless the user asks for that.`,
    deleted: `The user deleted the memory file ${file} themselves, in the memory panel. Do not write it or what it said again, unless the user asks for that.`,
    restored: `The user brought the deleted memory file ${file} back themselves, in the memory panel. What it says counts again.`,
  }[action];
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

function scopeOf(name: "trip" | "personal", tripId: string): MemoryScope {
  return name === "trip" ? { tripId } : "personal";
}

/** Makes a route that parses the body and runs as the signed-in user. */
type MakeRoute = <T>(
  schema: z.ZodType<T>,
  run: (db: TripsDb, userId: string, body: T) => Promise<Response>,
) => (request: Request) => Promise<Response>;

/** The routes of the memory panel: the notes of the trip and the user's own. */
export function makeMemoryRoutes(route: MakeRoute) {
  const memoryList = route(tripBody, async (db, userId, { tripId }) => {
    const found = await asViewer(
      db,
      userId,
      async (tx): Promise<MemoryLists | null> => {
        if ((await tripRole.read(tx, tripId)) === null) return null;
        const [trip, personal, tripDeleted, personalDeleted] =
          await Promise.all([
            memories.list(tx, { tripId }),
            memories.list(tx, "personal"),
            memories.listDeleted(tx, { tripId }),
            memories.listDeleted(tx, "personal"),
          ]);
        return {
          trip: trip.map(memoryFile),
          personal: personal.map(memoryFile),
          deleted: { trip: tripDeleted, personal: personalDeleted },
        };
      },
    );
    return found ? json(found) : refusals.notFound();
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
          if (!(await tripRole.canEdit(tx, tripId))) return "forbidden";
          const memoryScope = scopeOf(scope, tripId);
          const before = await memories.read(tx, memoryScope, path);
          const written = await memories.write(tx, memoryScope, path, content);
          if (written === "written" && before && before.content !== content) {
            await tellAssistant(tx, tripId, scope, path, "changed");
          }
          return written;
        }),
      );
      if (result === "busy") return refusals.busy();
      if (result === "written") return json({ ok: true });
      if (result === "forbidden") return refusals.notFound();
      return json({ error: result }, 422);
    },
  );

  const memoryDelete = route(
    z.strictObject({ tripId: z.uuid(), scope: scopeName, path: memoryPath }),
    async (db, userId, { tripId, scope, path }) => {
      const deleted = await whileNoTurn(() =>
        asViewer(db, userId, async (tx) => {
          if (!(await tripRole.canEdit(tx, tripId))) return false;
          const memoryScope = scopeOf(scope, tripId);
          // The store deletes a whole directory by its prefix. The panel deletes one file, so the file must exist.
          if (!(await memories.read(tx, memoryScope, path))) return false;
          const removed = (await memories.remove(tx, memoryScope, path)) ?? 0;
          if (removed === 0) return false;
          await tellAssistant(tx, tripId, scope, path, "deleted");
          return true;
        }),
      );
      if (deleted === "busy") return refusals.busy();
      return deleted ? json({ ok: true }) : refusals.notFound();
    },
  );

  const memoryRestore = route(
    z.strictObject({ tripId: z.uuid(), scope: scopeName, id: z.uuid() }),
    async (db, userId, { tripId, scope, id }) => {
      const result = await whileNoTurn(() =>
        asViewer(db, userId, async (tx) => {
          if (!(await tripRole.canEdit(tx, tripId))) return "missing";
          const deleted = await memories.listDeleted(
            tx,
            scopeOf(scope, tripId),
          );
          const memory = deleted.find((each) => each.id === id);
          if (!memory) return "missing";
          const restored = await memories.restore(tx, id);
          if (restored === "restored") {
            await tellAssistant(tx, tripId, scope, memory.path, "restored");
          }
          return restored;
        }),
      );
      if (result === "busy") return refusals.busy();
      if (result === "restored") return json({ ok: true });
      if (result === "missing") return refusals.notFound();
      return json({ error: result }, 422);
    },
  );

  return { memoryList, memoryWrite, memoryDelete, memoryRestore };
}
