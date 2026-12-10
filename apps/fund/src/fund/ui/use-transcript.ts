import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  transcriptEntry,
  type TranscriptEntry,
} from "../runner/transcript-entry.ts";

const POLL_MS = 4_000;

const pageSchema = z.object({
  entries: z.array(transcriptEntry),
  cursor: z.string().nullable(),
  more: z.boolean(),
  open: z.boolean(),
});

export interface AgentTranscript {
  entries: readonly TranscriptEntry[];
  /** `loading` until the first page arrives, then `ready`; `unavailable` on a server that keeps no transcripts, `failed` when the last read failed. */
  status: "loading" | "ready" | "unavailable" | "failed";
}

const LOADING: AgentTranscript = { entries: [], status: "loading" };

async function fetchPage(
  teamSessionId: string,
  agent: string,
  cursor: string | null,
): Promise<z.infer<typeof pageSchema> | "unavailable" | null> {
  const query = new URLSearchParams({ agent });
  if (cursor !== null) query.set("after", cursor);
  const response = await fetch(
    `/api/team-sessions/${teamSessionId}/transcript?${query.toString()}`,
    { cache: "no-store" },
  ).catch(() => null);
  if (response?.status === 503) return "unavailable";
  if (response === null || !response.ok) return null;
  const page = pageSchema.safeParse(await response.json().catch(() => null));
  return page.success ? page.data : null;
}

/**
 * The transcript of `agent` in a session, fetched while `agent` is not null:
 * first every page, then a new fetch every few seconds while the session
 * runs. The entries already fetched for each agent are kept, so reopening an
 * agent continues from where its last fetch stopped.
 */
export function useTranscript(
  teamSessionId: string,
  agent: string | null,
): AgentTranscript {
  const [kept, setKept] = useState<ReadonlyMap<string, AgentTranscript>>(
    () => new Map(),
  );
  const progressRef = useRef(
    new Map<string, { cursor: string | null; done: boolean }>(),
  );

  useEffect(() => {
    if (agent === null) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const update = (change: (before: AgentTranscript) => AgentTranscript) => {
      setKept((current) =>
        new Map(current).set(agent, change(current.get(agent) ?? LOADING)),
      );
    };
    const read = async () => {
      const known = progressRef.current.get(agent) ?? {
        cursor: null,
        done: false,
      };
      if (known.done) return;
      const page = await fetchPage(teamSessionId, agent, known.cursor);
      if (stopped) return;
      if (page === "unavailable") {
        progressRef.current.set(agent, { ...known, done: true });
        update((before) => ({ ...before, status: "unavailable" }));
        return;
      }
      if (page === null) {
        update((before) => ({ ...before, status: "failed" }));
        timer = setTimeout(() => void read(), POLL_MS);
        return;
      }
      progressRef.current.set(agent, {
        cursor: page.cursor,
        done: !page.more && !page.open,
      });
      update((before) => ({
        entries:
          page.entries.length === 0
            ? before.entries
            : [...before.entries, ...page.entries],
        status: "ready",
      }));
      if (page.more) void read();
      else if (page.open) timer = setTimeout(() => void read(), POLL_MS);
    };
    void read();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [teamSessionId, agent]);

  return agent === null ? LOADING : (kept.get(agent) ?? LOADING);
}
