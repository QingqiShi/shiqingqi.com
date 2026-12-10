import { cache } from "react";
import "server-only";
import type { AssistantSession } from "../auth/types.ts";
import { verifiedUserId } from "../auth/verified-session.ts";
import { getAssistantDb } from "./get-assistant-db.ts";
import { scopeTo, type UserScope } from "./scope-to.ts";

const scopeOf = cache((userId: string): UserScope =>
  scopeTo(getAssistantDb(), userId),
);

/**
 * The scope of the session's user. It takes the session, not a user id, so
 * that only a user whose session cookie was verified gets a scope; anything
 * that is not a real session throws. Within one render, every call for the
 * same user returns the same scope, so reads cached per scope run once.
 */
export function getUserScope(session: AssistantSession): UserScope {
  return scopeOf(verifiedUserId(session));
}
