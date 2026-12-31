import { randomUUID } from "node:crypto";
import { hashToken } from "@tuja/server-auth/hash-token";
import { and, eq, gt, lte } from "drizzle-orm";
import type { AgentsDb } from "#src/db/types.ts";
import type { ProjectChangeScope } from "#src/projects/in-project.ts";
import { apiKeyStore, newKey } from "./api-key-store.ts";
import { keyRequests } from "./key-requests-schema.ts";

const LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** Makes a key that opens nothing until a person approves it. This is the only time that the whole key is available. */
async function create(db: AgentsDb, app: string, now: Date) {
  await db.delete(keyRequests).where(lte(keyRequests.expiresAt, now));
  const { key, ending, keyHash } = newKey();
  const id = randomUUID();
  const expiresAt = new Date(now.getTime() + LIFETIME_MS);
  await db.insert(keyRequests).values({ id, app, ending, keyHash, expiresAt });
  return { id, key, ending, expiresAt };
}

/** What a person sees before they approve a key. */
async function find(db: AgentsDb, id: string, now: Date) {
  const rows = await db
    .select({ app: keyRequests.app, ending: keyRequests.ending })
    .from(keyRequests)
    .where(and(eq(keyRequests.id, id), gt(keyRequests.expiresAt, now)));
  return rows.at(0) ?? null;
}

/** The request of a key that still waits for its approval, or null. */
async function idOf(db: AgentsDb, key: string, now: Date) {
  const rows = await db
    .select({ id: keyRequests.id })
    .from(keyRequests)
    .where(
      and(
        eq(keyRequests.keyHash, hashToken(key)),
        gt(keyRequests.expiresAt, now),
      ),
    );
  return rows.at(0)?.id ?? null;
}

/** Makes the key of a request a key of the project. A request can be approved once. */
async function approve(scope: ProjectChangeScope, id: string, now: Date) {
  if (await apiKeyStore.isFull(scope)) return "too_many_keys";
  const approved = await scope.tx
    .delete(keyRequests)
    .where(and(eq(keyRequests.id, id), gt(keyRequests.expiresAt, now)))
    .returning({
      app: keyRequests.app,
      ending: keyRequests.ending,
      keyHash: keyRequests.keyHash,
    });
  const request = approved.at(0);
  if (!request) return "no_such_request";
  await apiKeyStore.add(scope, request);
  return "approved";
}

export const keyRequestStore = { create, find, idOf, approve };
