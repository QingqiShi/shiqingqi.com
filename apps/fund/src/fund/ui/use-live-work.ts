import type { Subagents } from "../runner-events/step-subagents.ts";
import type { StartedSubagent } from "./transcript-rows.ts";
import { useFeedTranscripts, type AgentTranscript } from "./use-transcript.ts";
import {
  startedSubagents,
  workItems,
  type FeedTranscript,
  type WorkItem,
} from "./work-items.ts";

const NOTHING: FeedTranscript = { entries: [], ids: [] };

/** The work of a session so far, as it comes in, from the transcripts of its manager `pm` and of the sub-agents that it sent; nothing while `pm` is null. `subagents` are the ones at work, which the runner reports before their start reaches the manager's transcript. */
export function useLiveWork(
  teamSessionId: string,
  pm: string | null,
  subagents: Subagents,
): { work: WorkItem[]; status: AgentTranscript["status"] } {
  const manager = useFeedTranscripts(teamSessionId, pm === null ? [] : [pm]);
  const own = pm === null ? undefined : manager.get(pm);
  const sent = new Map<string, StartedSubagent>(
    pm === null
      ? []
      : [
          ...Object.values(subagents),
          ...startedSubagents(own?.entries ?? []),
        ].map((subagent) => [subagent.id, subagent]),
  );
  const transcripts = useFeedTranscripts(
    teamSessionId,
    [...sent.keys()].sort(),
  );
  return {
    work:
      pm === null
        ? []
        : workItems(
            own ?? NOTHING,
            [...sent.values()].map((subagent) => ({
              subagent,
              transcript: transcripts.get(subagent.id) ?? NOTHING,
            })),
          ),
    status: own?.status ?? "loading",
  };
}
