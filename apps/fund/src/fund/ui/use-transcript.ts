import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { transcriptEntryIds } from "../runner/transcript-entry-ids.ts";
import {
  TRANSCRIPT_VERSION,
  subagentId,
  transcriptEntry,
  type TranscriptEntry,
} from "../runner/transcript-entry.ts";
import { segmentPageSchema } from "../streams/segment-name.ts";

const POLL_MS = 4_000;
/** While the session runs, the index is listed again this often, for a new agent session. */
const RELIST_MS = 60_000;
/** While the agent has no transcript yet, or its last segment is sealed or did not grow, the index is listed again this often: the agent may write to a new segment, as a new runner process does. */
const QUIET_RELIST_MS = 15_000;
/** In a feed, a transcript that does not grow is asked for less and less often, down to this. */
const RESTING_POLL_MS = 20_000;
/** A sub-agent that has said nothing for `DONE_MS` has almost surely finished. Its transcript stays open until the runner process ends, so a feed asks for it only this often. */
const DONE_POLL_MS = 120_000;
const DONE_MS = 300_000;

const indexSchema = z.object({
  open: z.boolean(),
  agentSessions: z.array(
    z.object({
      id: z.string(),
      segments: z.array(
        z.object({
          name: z.string(),
          fromLine: z.number(),
          firstAt: z.number(),
        }),
      ),
    }),
  ),
});
const pageSchema = segmentPageSchema(transcriptEntry);

interface Place {
  agentSession: string;
  name: string;
  firstAt: number;
}

interface Loaded {
  items: TranscriptEntry[];
  sealed: boolean;
  toLine: number;
  etag: string | null;
}

interface AgentState {
  /** Every segment of the agent's transcript, in order. */
  places: Place[];
  open: boolean;
  loaded: Map<string, Loaded>;
  /** The loaded segments are `places[first]` to `places[last]`; last is -1 before any is. */
  first: number;
  last: number;
  status: AgentTranscript["status"];
  listedAt: number;
  /** When a fetch for the agent last failed, in epoch milliseconds. */
  failedAt: number;
  /** True when the reader asked for earlier entries while fetches were resting. */
  earlierWanted: boolean;
  /** When the end of the transcript was last asked for, and when it last grew, in epoch milliseconds. */
  polledAt: number;
  grewAt: number;
}

/** Whose transcript to follow, and how. */
interface Followed {
  teamSessionId: string;
  agent: string;
  /** True to load the whole transcript, with only the entries that the chat of the room shows. */
  feed: boolean;
}

export interface AgentTranscript {
  entries: readonly TranscriptEntry[];
  /** An id for each of `entries` that stays the same when earlier entries are loaded. */
  ids: readonly string[];
  /** `loading` until the first segment arrives, then `ready`; `unavailable` on a server that keeps no transcripts, `failed` when the last read failed. */
  status: "loading" | "ready" | "unavailable" | "failed";
  /** True when earlier entries can be loaded with `loadEarlier`. */
  earlier: boolean;
}

const keyOf = (place: Place) => `${place.agentSession}/${place.name}`;

function entriesOf(state: AgentState): {
  entries: TranscriptEntry[];
  ids: string[];
} {
  if (state.last === -1) return { entries: [], ids: [] };
  const entries: TranscriptEntry[] = [];
  const ids: string[] = [];
  for (const place of state.places.slice(state.first, state.last + 1)) {
    const items = state.loaded.get(keyOf(place))?.items ?? [];
    entries.push(...items);
    ids.push(...transcriptEntryIds(place.agentSession, items));
  }
  return { entries, ids };
}

async function fetchIndex({ teamSessionId, agent }: Followed) {
  const response = await fetch(
    `/api/team-sessions/${teamSessionId}/transcript?${new URLSearchParams({ agent }).toString()}`,
    { cache: "no-store" },
  ).catch(() => null);
  if (response?.status === 503) return "unavailable" as const;
  if (response === null || !response.ok) return null;
  const index = indexSchema.safeParse(await response.json().catch(() => null));
  if (!index.success) return null;
  return {
    open: index.data.open,
    places: index.data.agentSessions.flatMap(({ id, segments }) =>
      segments.map(({ name, firstAt }) => ({
        agentSession: id,
        name,
        firstAt,
      })),
    ),
  };
}

/** A segment from the line `after` on. A whole segment comes from the browser's cache once it is sealed; a later part is asked for with its etag, and null means it did not change. */
async function fetchSegment(
  { teamSessionId, agent, feed }: Followed,
  place: Place,
  since?: { after: number; etag: string | null },
) {
  const query = new URLSearchParams({
    agent,
    agentSession: place.agentSession,
    name: place.name,
    v: String(TRANSCRIPT_VERSION),
  });
  if (feed) query.set("only", "feed");
  if (since !== undefined) query.set("after", String(since.after));
  const response = await fetch(
    `/api/team-sessions/${teamSessionId}/transcript/segment?${query.toString()}`,
    since === undefined
      ? {}
      : {
          cache: "no-store",
          headers: since.etag === null ? {} : { "If-None-Match": since.etag },
        },
  ).catch(() => null);
  if (response?.status === 304) return "unchanged" as const;
  if (response === null || !response.ok) return null;
  const page = pageSchema.safeParse(await response.json().catch(() => null));
  return page.success
    ? { ...page.data, etag: response.headers.get("ETag") }
    : null;
}

/** The index of the last place that began at or before `until`; -1 when none did. */
function placeAt(places: readonly Place[], until: number): number {
  return places.findLastIndex((place) => place.firstAt <= until);
}

/** Loads `places[index]` unless it is loaded; false when that failed. */
async function load(
  followed: Followed,
  state: AgentState,
  index: number,
): Promise<boolean> {
  const place = state.places[index];
  if (state.loaded.has(keyOf(place))) return true;
  const page = await fetchSegment(followed, place);
  if (page === null || page === "unchanged") {
    state.status = "failed";
    state.failedAt = Date.now();
    return false;
  }
  if (state.status === "failed") state.status = "ready";
  state.loaded.set(keyOf(place), {
    items: page.items,
    sealed: page.sealed,
    toLine: page.toLine,
    etag: page.etag,
  });
  return true;
}

/** Lists the segments, and loads the one at the end, or at the playhead `until`, or for a feed all of them, when none is loaded yet, and the new ones when the end is loaded. */
async function list(
  followed: Followed,
  state: AgentState,
  until: number | null,
): Promise<void> {
  const index = await fetchIndex(followed);
  state.listedAt = Date.now();
  if (index === "unavailable") {
    state.status = "unavailable";
    return;
  }
  if (index === null) {
    state.status = "failed";
    state.failedAt = Date.now();
    return;
  }
  const atEnd = state.last !== -1 && state.last === state.places.length - 1;
  state.places = index.places;
  state.open = index.open;
  if (state.last === -1) {
    if (index.places.length === 0) {
      state.status = "ready";
      return;
    }
    const target =
      until === null
        ? index.places.length - 1
        : Math.max(0, placeAt(index.places, until));
    const first = followed.feed ? 0 : target;
    const loads = await Promise.all(
      state.places
        .slice(first, target + 1)
        .map((_, offset) => load(followed, state, first + offset)),
    );
    if (loads.includes(false)) {
      state.status = "failed";
      return;
    }
    state.first = first;
    state.last = target;
  }
  if (atEnd && state.last < state.places.length - 1) {
    // A runner process that stopped without sealing left this one growing.
    if ((await catchUp(followed, state, state.last)) === "failed") {
      return;
    }
  }
  while (atEnd && state.last < state.places.length - 1) {
    if (!(await load(followed, state, state.last + 1))) return;
    state.last += 1;
  }
  state.status = "ready";
}

/** Fetches what the segment at `index` gained since it was loaded. "sealed" when this fetch found it sealed, "final" when it was already. */
async function catchUp(
  followed: Followed,
  state: AgentState,
  index: number,
): Promise<"failed" | "unchanged" | "growing" | "sealed" | "final"> {
  const place = state.places[index];
  const loaded = state.loaded.get(keyOf(place));
  if (loaded === undefined || loaded.sealed) return "final";
  const page = await fetchSegment(followed, place, {
    after: loaded.toLine,
    etag: loaded.etag,
  });
  if (page === null) {
    state.status = "failed";
    state.failedAt = Date.now();
    return "failed";
  }
  state.status = "ready";
  if (page === "unchanged") return "unchanged";
  loaded.items = [
    ...loaded.items,
    ...page.items.filter((entry) => entry.line >= loaded.toLine),
  ];
  loaded.toLine = Math.max(loaded.toLine, page.toLine);
  loaded.sealed = page.sealed;
  loaded.etag = page.etag;
  return page.sealed ? "sealed" : "growing";
}

function isSubagent({ agent }: Followed): boolean {
  return subagentId.safeParse(agent).success;
}

/** Whether a feed leaves the transcript alone for now, because it has not grown for a while. */
function feedRests(followed: Followed, state: AgentState): boolean {
  if (state.last === -1) return false;
  const now = Date.now();
  const quiet = now - state.grewAt;
  const rest =
    quiet > DONE_MS && isSubagent(followed) ? DONE_POLL_MS : RESTING_POLL_MS;
  return now - state.polledAt < Math.min(rest, quiet / 3);
}

/** Fetches what the last segment gained, and lists the segments again when it was just sealed, or a while ago. In a replay that has not reached the end, the playhead loads the next segments instead. */
async function poll(followed: Followed, state: AgentState): Promise<void> {
  const listedFor = Date.now() - state.listedAt;
  if (state.last === -1) {
    if (listedFor > QUIET_RELIST_MS) {
      await list(followed, state, null);
    }
    return;
  }
  if (state.last !== state.places.length - 1) return;
  state.polledAt = Date.now();
  const tail = await catchUp(followed, state, state.last);
  if (tail === "growing" || tail === "sealed") state.grewAt = Date.now();
  // A sub-agent never goes on in a later runner process.
  const relistMs =
    tail === "growing" || isSubagent(followed) ? RELIST_MS : QUIET_RELIST_MS;
  if (tail === "sealed" || listedFor > relistMs) {
    await list(followed, state, null);
  }
}

const EMPTY: AgentTranscript = {
  entries: [],
  ids: [],
  status: "loading",
  earlier: false,
};

function viewOf(state: AgentState): AgentTranscript {
  return {
    ...entriesOf(state),
    status: state.status,
    earlier: state.last !== -1 && state.first > 0,
  };
}

interface Steps {
  advance: () => void;
  earlier: () => void;
  stop: () => void;
}

/** Follows one transcript into `state`, one fetch at a time (`busy` holds the agents with one under way), and calls `show` after each step. */
function follow(
  followed: Followed,
  state: AgentState,
  {
    busy,
    playhead,
    show,
  }: {
    busy: Set<string>;
    playhead: () => number | null;
    show: () => void;
  },
): Steps {
  const { agent, feed } = followed;
  /** Runs `work` unless a step for the agent still runs, then shows the result. */
  const step = (work: () => Promise<unknown>) => {
    if (busy.has(agent)) return;
    busy.add(agent);
    void work()
      .catch(() => {
        state.status = "failed";
        state.failedAt = Date.now();
      })
      .then(() => {
        busy.delete(agent);
        show();
      });
  };
  /** True while the page is hidden, or for a while after a fetch failed: only the timer's `tick` fetches then, so a failing fetch is not retried on every render. */
  const resting = () =>
    document.visibilityState !== "visible" ||
    Date.now() - state.failedAt < POLL_MS;
  /** Loads the next segment once the replay's playhead reaches it, or the replay ends. */
  const advance = (fromTick: boolean) => {
    const until = playhead();
    const next = state.places.at(state.last + 1);
    if (
      (!fromTick && resting()) ||
      state.last === -1 ||
      next === undefined ||
      (until !== null && next.firstAt > until)
    ) {
      return false;
    }
    step(async () => {
      if (await load(followed, state, state.last + 1)) state.last += 1;
    });
    return true;
  };
  /** Loads the segment before the first loaded one; while resting, the next `tick` does. */
  const earlier = (fromTick: boolean) => {
    if (state.last === -1 || state.first <= 0) return;
    if (!fromTick && resting()) {
      state.earlierWanted = true;
      return;
    }
    state.earlierWanted = false;
    step(async () => {
      if (await load(followed, state, state.first - 1)) state.first -= 1;
    });
  };
  const tick = () => {
    if (document.visibilityState !== "visible") return;
    if (state.status === "failed" && state.last === -1) {
      step(() => list(followed, state, playhead()));
      return;
    }
    if (state.earlierWanted) {
      earlier(true);
      return;
    }
    if (advance(true)) return;
    if (state.open && state.status !== "unavailable") {
      if (feed && feedRests(followed, state)) return;
      step(() => poll(followed, state));
    }
  };
  if (state.listedAt === 0) step(() => list(followed, state, playhead()));
  // The playhead may have moved while the sheet was closed.
  else advance(false);
  const timer = setInterval(tick, POLL_MS);
  document.addEventListener("visibilitychange", tick);
  return {
    advance: () => {
      advance(false);
    },
    earlier: () => {
      earlier(false);
    },
    stop: () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    },
  };
}

function newState(): AgentState {
  return {
    places: [],
    open: false,
    loaded: new Map(),
    first: 0,
    last: -1,
    status: "loading",
    listedAt: 0,
    failedAt: 0,
    earlierWanted: false,
    polledAt: 0,
    grewAt: Date.now(),
  };
}

/** Follows the transcripts of `agents` in a session, and gives each one by agent once it has something to show. */
function useFollowed(
  teamSessionId: string,
  agents: readonly string[],
  { until, feed }: { until: number | null; feed: boolean },
) {
  const statesRef = useRef(new Map<string, AgentState>());
  const busyRef = useRef(new Set<string>());
  const untilRef = useRef(until);
  const stepsRef = useRef(new Map<string, Steps>());
  const [views, setViews] = useState<ReadonlyMap<string, AgentTranscript>>(
    () => new Map(),
  );

  useEffect(() => {
    untilRef.current = until;
    for (const steps of stepsRef.current.values()) steps.advance();
  });

  const key = agents.join(" ");
  useEffect(() => {
    const running = stepsRef.current;
    for (const agent of key.split(" ").filter(Boolean)) {
      const state = statesRef.current.get(agent) ?? newState();
      statesRef.current.set(agent, state);
      running.set(
        agent,
        follow({ teamSessionId, agent, feed }, state, {
          busy: busyRef.current,
          playhead: () => untilRef.current,
          show: () => {
            setViews((current) => new Map(current).set(agent, viewOf(state)));
          },
        }),
      );
    }
    return () => {
      for (const { stop } of running.values()) stop();
      running.clear();
    };
  }, [teamSessionId, key, feed]);

  return { views, stepsRef };
}

/**
 * The transcript of `agent` in a session, fetched one segment at a time
 * (`streams/segment-name.ts`). It loads the segment that holds the end, or
 * in a replay the one that holds the playhead `until`, then later ones as
 * the playhead reaches them, and earlier ones on `loadEarlier`. While the
 * session runs and the page is visible it asks for the new part of the last
 * segment every few seconds, and lists the segments again when that one is
 * sealed. The segments fetched for each agent are kept, so reopening an
 * agent continues from where it stopped.
 */
export function useTranscript(
  teamSessionId: string,
  agent: string,
  until: number | null,
): AgentTranscript & { loadEarlier: () => void } {
  const { views, stepsRef } = useFollowed(teamSessionId, [agent], {
    until,
    feed: false,
  });
  return {
    ...(views.get(agent) ?? EMPTY),
    loadEarlier: () => {
      stepsRef.current.get(agent)?.earlier();
    },
  };
}

/** The whole transcripts of `agents` in a running session, by agent, with only the entries that the chat of the room shows (`feedEntries`). They grow as the session goes on. */
export function useFeedTranscripts(
  teamSessionId: string,
  agents: readonly string[],
): ReadonlyMap<string, AgentTranscript> {
  return useFollowed(teamSessionId, agents, { until: null, feed: true }).views;
}
