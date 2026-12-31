import { draftStore, type Draft } from "./draft-store.ts";

/** Saves the changes of one project, one request for each agent, and drops each draft that the server saved. False when a request failed. */
export async function saveDrafts(
  projectId: string,
  drafts: readonly Draft[],
): Promise<boolean> {
  const byAgent = Map.groupBy(drafts, ({ agentId }) => agentId);
  const results = await Promise.all(
    [...byAgent].map(async ([agentId, changes]) => {
      try {
        const response = await fetch("/api/values", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId,
            agentId,
            changes: changes.map(({ key, after }) => ({ key, value: after })),
          }),
        });
        if (!response.ok) return false;
      } catch {
        return false;
      }
      changes.forEach(draftStore.remove);
      return true;
    }),
  );
  return results.every(Boolean);
}
