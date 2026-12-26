import type { HarnessEdits } from "@tuja/agent-harness/types";
import { revalidateTag, unstable_cache } from "next/cache";
import "server-only";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { currentEdits } from "./current-edits.ts";

function editsTag(agentId: string): string {
  return `harness-edits:${agentId}`;
}

/**
 * `currentEdits` through Next's data cache. The other apps ask often, and a
 * read of the database for each request would keep it from going to sleep.
 */
export function readCachedEdits(agentId: string): Promise<HarnessEdits> {
  return unstable_cache(
    () => currentEdits(getAgentsDb(), agentId),
    ["harness-edits", agentId],
    {
      tags: [editsTag(agentId)],
      // A read that starts before a save and ends after it caches the old
      // edits. Without a limit they would stay until the next save.
      revalidate: 60 * 60,
    },
  )();
}

/** Makes the next `readCachedEdits` of the agent read the database. */
export function clearCachedEdits(agentId: string): void {
  revalidateTag(editsTag(agentId), { expire: 0 });
}
