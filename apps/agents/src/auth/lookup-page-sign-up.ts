import "server-only";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { agentsAuthStore } from "./agents-auth-store.ts";

/** The sign-up that a link's token opens, or null when the link has ended. */
export function lookupPageSignUp(token: string) {
  return agentsAuthStore.lookupSignUp(getAgentsDb(), token, new Date());
}
