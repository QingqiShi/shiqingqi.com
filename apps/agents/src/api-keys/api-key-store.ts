import { randomUUID } from "node:crypto";
import { generateToken } from "@tuja/server-auth/generate-token";
import { hashToken } from "@tuja/server-auth/hash-token";
import { and, count, desc, eq, isNull, lt, or } from "drizzle-orm";
import type { AgentsDb } from "#src/db/types.ts";
import type {
  ProjectChangeScope,
  ProjectScope,
} from "#src/projects/in-project.ts";
import { apiKeys } from "./api-keys-schema.ts";

/** It makes a leaked key easy to find in code. */
const PREFIX = "agents_";
const ENDING_LENGTH = 4;
const MAX_KEYS = 20;
/** `last_used_at` is at most this old, so that most requests write nothing. */
const LAST_USED_PRECISION_MS = 60 * 60 * 1000;

/** Creates a key, or gives null when the project has too many. This is the only time that the whole key is available. */
async function create({ tx, projectId }: ProjectChangeScope) {
  const [{ total }] = await tx
    .select({ total: count() })
    .from(apiKeys)
    .where(eq(apiKeys.projectId, projectId));
  if (total >= MAX_KEYS) return null;
  const key = `${PREFIX}${generateToken()}`;
  await tx.insert(apiKeys).values({
    id: randomUUID(),
    projectId,
    ending: key.slice(-ENDING_LENGTH),
    keyHash: hashToken(key),
  });
  return key;
}

function list({ tx, projectId }: ProjectScope) {
  return tx
    .select({
      id: apiKeys.id,
      ending: apiKeys.ending,
      lastUsedAt: apiKeys.lastUsedAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.projectId, projectId))
    .orderBy(desc(apiKeys.createdAt));
}

async function remove({ tx, projectId }: ProjectChangeScope, id: string) {
  await tx
    .delete(apiKeys)
    .where(and(eq(apiKeys.projectId, projectId), eq(apiKeys.id, id)));
}

/** The project of a key, or null. It runs before the project is known, so it reads as the owner of the tables. */
async function projectOf(
  db: AgentsDb,
  key: string,
  now: Date,
): Promise<string | null> {
  if (!key.startsWith(PREFIX)) return null;
  const rows = await db
    .select({ id: apiKeys.id, projectId: apiKeys.projectId })
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, hashToken(key)));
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
  return found.projectId;
}

export const apiKeyStore = { create, list, remove, projectOf };
