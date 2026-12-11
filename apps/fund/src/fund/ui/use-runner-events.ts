import { useEffect, useState } from "react";
import { z } from "zod";
import {
  RUNNER_EVENTS_VERSION,
  runnerEventItem,
} from "../runner/runner-event-item.ts";
import type { LiveEvents } from "../runner-events/load-live-events.ts";
import {
  NO_ACTIVITY,
  processActivity,
  type ProcessActivity,
} from "../runner-events/process-activity.ts";
import {
  parseSegmentName,
  segmentPageSchema,
} from "../streams/segment-name.ts";

const POLL_MS = 5_000;
/** The segments are listed again this often while events keep arriving, for a new runner process. */
const RELIST_MS = 60_000;
/** The segments are listed again this often while no event arrives: the runner may have started a new process, which writes a new stream. */
const QUIET_RELIST_MS = 15_000;

const indexSchema = z.object({
  processes: z.array(
    z.object({
      process: z.number(),
      segments: z.array(z.object({ name: z.string(), fromLine: z.number() })),
    }),
  ),
});
const pageSchema = segmentPageSchema(runnerEventItem);

interface Followed {
  process: number;
  activity: ProcessActivity;
  /** The segment being read, from the line `after` on, with the etag of the last read. */
  name: string;
  after: number;
  etag: string | null;
  sealed: boolean;
  /** The segments after it that are known. */
  next: { name: string; fromLine: number }[];
  /** When, on this page's clock, the streams were last listed, and the last read brought events. */
  listedAt: number;
  changedAt: number;
}

/** Who is busy, as the events of the latest runner process say, and the server's clock when they were last read. */
export interface RunnerActivity {
  activity: ProcessActivity;
  serverNow: number;
}

function followedFrom(first: LiveEvents): Followed {
  return {
    process: first.process,
    activity: first.activity,
    name: first.tail.name,
    after: first.tail.after,
    etag: first.tail.etag === "" ? null : first.tail.etag,
    sealed: first.tail.sealed,
    next: [],
    listedAt: Date.now(),
    changedAt: Date.now(),
  };
}

async function listProcesses(teamSessionId: string) {
  const response = await fetch(`/api/team-sessions/${teamSessionId}/events`, {
    cache: "no-store",
  }).catch(() => null);
  if (response === null || !response.ok) return null;
  const index = indexSchema.safeParse(await response.json().catch(() => null));
  return index.success ? index.data.processes : null;
}

/** Folds what the followed segment gained since `after`. Null when the read failed. */
async function readOn(
  teamSessionId: string,
  followed: Followed,
): Promise<{ serverNow: number } | null> {
  const query = new URLSearchParams({
    process: String(followed.process),
    name: followed.name,
    v: String(RUNNER_EVENTS_VERSION),
    after: String(followed.after),
  });
  const response = await fetch(
    `/api/team-sessions/${teamSessionId}/events/segment?${query.toString()}`,
    {
      cache: "no-store",
      headers: followed.etag === null ? {} : { "If-None-Match": followed.etag },
    },
  ).catch(() => null);
  if (response === null || (!response.ok && response.status !== 304)) {
    return null;
  }
  const serverNow = Number(response.headers.get("Fund-Now") ?? Date.now());
  if (response.status === 304) return { serverNow };
  const page = pageSchema.safeParse(await response.json().catch(() => null));
  if (!page.success) return null;
  if (page.data.items.length > 0) followed.changedAt = Date.now();
  followed.activity = processActivity(page.data.items, followed.activity);
  followed.after += page.data.items.length;
  followed.etag = response.headers.get("ETag");
  followed.sealed = page.data.sealed;
  return { serverNow };
}

/** Lists the streams, and follows the latest runner process: from its first segment when it is new, or on to the next segment when the followed one is sealed. */
async function relist(
  teamSessionId: string,
  followed: Followed | null,
): Promise<Followed | null> {
  const latest = (await listProcesses(teamSessionId))?.at(-1);
  if (latest === undefined) return followed;
  if (followed === null || latest.process > followed.process) {
    const [first, ...next] = latest.segments;
    return {
      process: latest.process,
      activity: NO_ACTIVITY,
      name: first.name,
      after: first.fromLine,
      etag: null,
      sealed: false,
      next,
      listedAt: Date.now(),
      changedAt: Date.now(),
    };
  }
  const fromLine = parseSegmentName(followed.name)?.fromLine ?? 0;
  followed.next = latest.segments.filter(
    (segment) => segment.fromLine > fromLine,
  );
  followed.listedAt = Date.now();
  return followed;
}

/** Reads on, then moves on to the next segment while one is known: a writer starts a segment only once it is done with the one before, sealed or not. Null when a read failed. */
async function catchUp(
  teamSessionId: string,
  followed: Followed,
): Promise<{ serverNow: number } | null> {
  for (;;) {
    const next = followed.next.at(0);
    if (followed.sealed && next !== undefined) {
      followed.next = followed.next.slice(1);
      followed.name = next.name;
      followed.after = next.fromLine;
      followed.etag = null;
      followed.sealed = false;
      continue;
    }
    const read = await readOn(teamSessionId, followed);
    if (read === null || next === undefined) return read;
    followed.sealed = true;
  }
}

/**
 * Who is busy in a running session, from the events stream of its latest
 * runner process (`runner-events/load-live-events.ts`). It starts from what
 * the page was rendered with, then every few seconds, while the page is
 * visible, asks for the events after the ones it has. It lists the streams
 * again when the segment it reads is sealed, and now and then for a new
 * runner process. Null while no runner process wrote events, and while
 * `first` is undefined: the session is over.
 */
export function useRunnerEvents(
  teamSessionId: string,
  first: LiveEvents | null | undefined,
): RunnerActivity | null {
  const [shown, setShown] = useState<RunnerActivity | null>(() =>
    first == null ? null : { activity: first.activity, serverNow: first.now },
  );
  const [from, setFrom] = useState(first);
  if (from !== first) {
    setFrom(first);
    setShown(
      first == null ? null : { activity: first.activity, serverNow: first.now },
    );
  }

  useEffect(() => {
    if (from === undefined) return;
    let followed = from === null ? null : followedFrom(from);
    let firstListedAt = 0;
    let busy = false;
    let stopped = false;
    const poll = async () => {
      if (busy || document.hidden) return;
      busy = true;
      const listedAt = followed?.listedAt ?? firstListedAt;
      const listAfter =
        followed === null || Date.now() - followed.changedAt > QUIET_RELIST_MS
          ? QUIET_RELIST_MS
          : RELIST_MS;
      if (Date.now() - listedAt > listAfter) {
        firstListedAt = Date.now();
        followed = await relist(teamSessionId, followed);
      }
      const wasSealed = followed?.sealed ?? false;
      let read =
        followed === null ? null : await catchUp(teamSessionId, followed);
      if (followed !== null && !wasSealed && followed.sealed) {
        const moved = (await relist(teamSessionId, followed)) ?? followed;
        followed = moved;
        read = (await catchUp(teamSessionId, moved)) ?? read;
      }
      busy = false;
      if (stopped || followed === null || read === null) return;
      const { activity } = followed;
      setShown({ activity, serverNow: read.serverNow });
    };
    const onVisible = () => {
      void poll();
    };
    const timer = setInterval(onVisible, POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [teamSessionId, from]);

  return shown;
}
