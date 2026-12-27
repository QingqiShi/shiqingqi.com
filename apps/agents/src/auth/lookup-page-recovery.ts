import { lookupRecovery } from "@tuja/server-auth/lookup-recovery";
import "server-only";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { agentsAuthConfig } from "./make-agents-auth.ts";

/** The recovery that a link's token opens, or null when the link has ended. */
export function lookupPageRecovery(token: string) {
  return lookupRecovery(agentsAuthConfig, getAgentsDb(), token, new Date());
}
