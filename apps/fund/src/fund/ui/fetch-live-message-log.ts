import { z } from "zod";
import { agentContextSchema } from "../runner-events/agent-context-of.ts";

const liveMessageLogSchema = z.object({
  status: z.string(),
  messageLog: z.array(
    z.object({
      id: z.string(),
      position: z.number(),
      agent: z.string(),
      kind: z.string(),
      toAgents: z.array(z.string()),
      toEveryone: z.boolean(),
      body: z.string(),
      at: z.string(),
    }),
  ),
  agents: z
    .array(
      z.object({
        id: z.string(),
        role: z.string(),
        name: z.string(),
        dismissed: z.boolean(),
      }),
    )
    .nullable(),
  agentsStamp: z.string(),
  orders: z.string(),
  activity: z
    .object({
      quietFor: z.number(),
      working: z.array(
        z.object({ agent: z.string(), tool: z.string().nullable() }),
      ),
      contexts: z.record(z.string(), agentContextSchema),
    })
    .nullable(),
});

export type FetchedLiveMessageLog = z.infer<typeof liveMessageLogSchema>;

/** Fetches a session's status, its message log after the position `after`, the stamp of its orders, and the team if it changed since the stamp `agents`. Null when the server gave no valid answer. */
export async function fetchLiveMessageLog(
  teamSessionId: string,
  after: number,
  agents: string,
): Promise<FetchedLiveMessageLog | null> {
  const query = new URLSearchParams({ after: String(after), agents });
  const response = await fetch(
    `/api/team-sessions/${teamSessionId}/message-log?${query}`,
    {
      cache: "no-store",
    },
  ).catch(() => null);
  if (response === null || !response.ok) return null;
  const answer = liveMessageLogSchema.safeParse(
    await response.json().catch(() => null),
  );
  return answer.success ? answer.data : null;
}
