import { randomUUID } from "node:crypto";
import { generateToken } from "@tuja/server-auth/generate-token";
import { hashToken } from "@tuja/server-auth/hash-token";
import { and, count, desc, eq, isNotNull, isNull, lt, or } from "drizzle-orm";
import type { AgentsDb } from "#src/db/types.ts";
import type {
  ProjectChangeScope,
  ProjectScope,
} from "#src/projects/in-project.ts";
import { projects } from "#src/projects/projects-schema.ts";
import { apiKeys } from "./api-keys-schema.ts";

/** It makes a leaked key easy to find in code. */
const PREFIX = "agents_";
const ENDING_LENGTH = 4;
const MAX_KEYS = 20;
/** `last_used_at` is at most this old, so that most requests write nothing. */
const LAST_USED_PRECISION_MS = 60 * 60 * 1000;

/** A key opens the agents that its app registered in the project, and no others. */
export interface KeyAccess {
  projectId: string;
  app: string;
}

/** A new key, with the parts of it that the database holds. */
export function newKey() {
  const key = `${PREFIX}${generateToken()}`;
  return { key, ending: key.slice(-ENDING_LENGTH), keyHash: hashToken(key) };
}

async function isFull({ tx, projectId }: ProjectScope) {
  const [{ total }] = await tx
    .select({ total: count() })
    .from(apiKeys)
    .where(and(eq(apiKeys.projectId, projectId), isNull(apiKeys.deletedAt)));
  return total >= MAX_KEYS;
}

async function add(
  { tx, projectId }: ProjectChangeScope,
  given: Pick<typeof apiKeys.$inferSelect, "app" | "ending" | "keyHash">,
) {
  await tx.insert(apiKeys).values({ ...given, id: randomUUID(), projectId });
}

/** Creates a key, or gives null when the project has too many. This is the only time that the whole key is available. */
async function create(scope: ProjectChangeScope, app: string) {
  if (await isFull(scope)) return null;
  const { key, ending, keyHash } = newKey();
  await add(scope, { app, ending, keyHash });
  return key;
}

function list({ tx, projectId }: ProjectScope) {
  return tx
    .select({
      id: apiKeys.id,
      app: apiKeys.app,
      ending: apiKeys.ending,
      lastUsedAt: apiKeys.lastUsedAt,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.projectId, projectId), isNull(apiKeys.deletedAt)))
    .orderBy(desc(apiKeys.createdAt));
}

function listDeleted({ tx, projectId }: ProjectScope) {
  return tx
    .select({
      id: apiKeys.id,
      app: apiKeys.app,
      ending: apiKeys.ending,
      deletedAt: apiKeys.deletedAt,
    })
    .from(apiKeys)
    .where(and(eq(apiKeys.projectId, projectId), isNotNull(apiKeys.deletedAt)))
    .orderBy(desc(apiKeys.deletedAt));
}

/** The key stops working at once. Its row stays, so that the user can restore it. */
async function remove({ tx, projectId }: ProjectChangeScope, id: string) {
  await tx
    .update(apiKeys)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(apiKeys.projectId, projectId),
        eq(apiKeys.id, id),
        isNull(apiKeys.deletedAt),
      ),
    );
}

/** Makes a deleted key work again. */
async function restore(scope: ProjectChangeScope, id: string) {
  if (await isFull(scope)) return "too_many_keys";
  const { tx, projectId } = scope;
  await tx
    .update(apiKeys)
    .set({ deletedAt: null })
    .where(and(eq(apiKeys.projectId, projectId), eq(apiKeys.id, id)));
  return "restored";
}

/** What a key opens, or null for a key that does not exist or that was deleted, also with its account. It runs before the project is known, so it reads as the owner of the tables. */
async function accessOf(
  db: AgentsDb,
  key: string,
  now: Date,
): Promise<KeyAccess | null> {
  if (!key.startsWith(PREFIX)) return null;
  const rows = await db
    .select({
      id: apiKeys.id,
      projectId: apiKeys.projectId,
      app: apiKeys.app,
    })
    .from(apiKeys)
    .innerJoin(projects, eq(projects.id, apiKeys.projectId))
    .where(
      and(
        eq(apiKeys.keyHash, hashToken(key)),
        isNull(apiKeys.deletedAt),
        isNull(projects.deletedAt),
      ),
    );
  const found = rows.at(0);
  if (!found) return null;
  await db
    .update(apiKeys)
    .set({ lastUsedAt: now })
    .where(
      and(
        eq(apiKeys.id, found.id),
        or(
          isNull(apiKeys.lastUsedAt),
          lt(
            apiKeys.lastUsedAt,
            new Date(now.getTime() - LAST_USED_PRECISION_MS),
          ),
        ),
      ),
    );
  return { projectId: found.projectId, app: found.app };
}

export const apiKeyStore = {
  isFull,
  add,
  create,
  list,
  listDeleted,
  remove,
  restore,
  accessOf,
};
