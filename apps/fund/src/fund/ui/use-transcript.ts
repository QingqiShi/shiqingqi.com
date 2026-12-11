import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  TRANSCRIPT_VERSION,
  transcriptEntry,
  type TranscriptEntry,
} from "../runner/transcript-entry.ts";
import { segmentPageSchema } from "../streams/segment-name.ts";

const POLL_MS = 4_000;
/** While the session runs, the index is listed again this often, for a new agent session. */
const RELIST_MS = 60_000;
/** While the agent has no transcript yet, or its last segment is sealed or did not grow, the index is listed again this often: the agent may write to a new segment, as a new runner process does. */
const QUIET_RELIST_MS = 15_000;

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
    let line = -1;
    let inLine = 0;
    for (const entry of state.loaded.get(keyOf(place))?.items ?? []) {
      inLine = entry.line === line ? inLine + 1 : 0;
      line = entry.line;
      entries.push(entry);
      ids.push(`${place.agentSession}-${String(entry.line)}-${String(inLine)}`);
    }
  }
  return { entries, ids };
}

async function fetchIndex(teamSessionId: string, agent: string) {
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
  teamSessionId: string,
  agent: string,
  place: Place,
  since?: { after: number; etag: string | null },
) {
  const query = new URLSearchParams({
    agent,
    agentSession: place.agentSession,
    name: place.name,
    v: String(TRANSCRIPT_VERSION),
  });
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
  teamSessionId: string,
  agent: string,
  state: AgentState,
  index: number,
): Promise<boolean> {
  const place = state.places[index];
  if (state.loaded.has(keyOf(place))) return true;
  const page = await fetchSegment(teamSessionId, agent, place);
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

/** Lists the segments, and loads the one at the end, or at the playhead `until`, when none is loaded yet, and the new ones when the end is loaded. */
async function list(
  teamSessionId: string,
  agent: string,
  state: AgentState,
  until: number | null,
): Promise<void> {
  const index = await fetchIndex(teamSessionId, agent);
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
    if (!(await load(teamSessionId, agent, state, target))) return;
    state.first = target;
    state.last = target;
  }
  if (atEnd && state.last < state.places.length - 1) {
    // A runner process that stopped without sealing left this one growing.
    if ((await catchUp(teamSessionId, agent, state, state.last)) === "failed") {
      return;
    }
  }
  while (atEnd && state.last < state.places.length - 1) {
    if (!(await load(teamSessionId, agent, state, state.last + 1))) return;
    state.last += 1;
  }
  state.status = "ready";
}

/** Fetches what the segment at `index` gained since it was loaded. "sealed" when this fetch found it sealed, "final" when it was already. */
async function catchUp(
  teamSessionId: string,
  agent: string,
  state: AgentState,
  index: number,
): Promise<"failed" | "unchanged" | "growing" | "sealed" | "final"> {
  const place = state.places[index];
  const loaded = state.loaded.get(keyOf(place));
  if (loaded === undefined || loaded.sealed) return "final";
  const page = await fetchSegment(teamSessionId, agent, place, {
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

/** Fetches what the last segment gained, and lists the segments again when it was just sealed, or a while ago. In a replay that has not reached the end, the playhead loads the next segments instead. */
async function poll(
  teamSessionId: string,
  agent: string,
  state: AgentState,
): Promise<void> {
  const listedFor = Date.now() - state.listedAt;
  if (state.last === -1) {
    if (listedFor > QUIET_RELIST_MS) {
      await list(teamSessionId, agent, state, null);
    }
    return;
  }
  if (state.last !== state.places.length - 1) return;
  const tail = await catchUp(teamSessionId, agent, state, state.last);
  if (
    tail === "sealed" ||
    listedFor > (tail === "growing" ? RELIST_MS : QUIET_RELIST_MS)
  ) {
    await list(teamSessionId, agent, state, null);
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

/**
 * The transcript of `agent` in a session, fetched while `agent` is not
 * null, one segment at a time (`streams/segment-name.ts`). It loads the
 * segment that holds the end, or in a replay the one that holds the
 * playhead `until`, then later ones as the playhead reaches them, and
 * earlier ones on `loadEarlier`. While the session runs and the page is
 * visible it asks for the new part of the last segment every few seconds,
 * and lists the segments again when that one is sealed. The segments
 * fetched for each agent are kept, so reopening an agent continues from
 * where it stopped.
 */
export function useTranscript(
  teamSessionId: string,
  agent: string | null,
  until: number | null,
): AgentTranscript & { loadEarlier: () => void } {
  const statesRef = useRef(new Map<string, AgentState>());
  const busyRef = useRef(new Set<string>());
  const untilRef = useRef(until);
  const stepsRef = useRef<{
    advance: (fromTick: boolean) => boolean;
    earlier: () => void;
  } | null>(null);
  const [loadEarlier] = useState(() => () => {
    stepsRef.current?.earlier();
  });
  const [views, setViews] = useState<ReadonlyMap<string, AgentTranscript>>(
    () => new Map(),
  );

  useEffect(() => {
    untilRef.current = until;
    stepsRef.current?.advance(false);
  });

  useEffect(() => {
    if (agent === null) return;
    const states = statesRef.current;
    /** Runs `work` on the agent's state unless a step for the agent still runs, then shows the result. */
    const step = (work: (state: AgentState) => Promise<unknown>) => {
      const state = states.get(agent);
      const busy = busyRef.current;
      if (state === undefined || busy.has(agent)) return;
      busy.add(agent);
      void work(state)
        .catch(() => {
          state.status = "failed";
          state.failedAt = Date.now();
        })
        .then(() => {
          busy.delete(agent);
          setViews((current) => new Map(current).set(agent, viewOf(state)));
        });
    };
    /** True while the page is hidden, or for a while after a fetch failed: only the timer's `tick` fetches then, so a failing fetch is not retried on every render. */
    const resting = (state: AgentState) =>
      document.visibilityState !== "visible" ||
      Date.now() - state.failedAt < POLL_MS;
    /** Loads the next segment once the replay's playhead reaches it, or the replay ends. */
    const advance = (fromTick: boolean) => {
      const state = states.get(agent);
      const playhead = untilRef.current;
      const next = state?.places.at(state.last + 1);
      if (
        state === undefined ||
        (!fromTick && resting(state)) ||
        state.last === -1 ||
        next === undefined ||
        (playhead !== null && next.firstAt > playhead)
      ) {
        return false;
      }
      step(async () => {
        if (await load(teamSessionId, agent, state, state.last + 1)) {
          state.last += 1;
        }
      });
      return true;
    };
    const tick = () => {
      const state = states.get(agent);
      if (state === undefined || document.visibilityState !== "visible") {
        return;
      }
      if (state.status === "failed" && state.last === -1) {
        step(() => list(teamSessionId, agent, state, untilRef.current));
        return;
      }
      if (state.earlierWanted) {
        earlier(true);
        return;
      }
      if (advance(true)) return;
      if (state.open && state.status !== "unavailable") {
        step(() => poll(teamSessionId, agent, state));
      }
    };
    /** Loads the segment before the first loaded one; while resting, the next `tick` does. */
    const earlier = (fromTick: boolean) => {
      const state = states.get(agent);
      if (state === undefined || state.last === -1 || state.first <= 0) return;
      if (!fromTick && resting(state)) {
        state.earlierWanted = true;
        return;
      }
      state.earlierWanted = false;
      step(async () => {
        if (await load(teamSessionId, agent, state, state.first - 1)) {
          state.first -= 1;
        }
      });
    };
    stepsRef.current = {
      advance,
      earlier: () => {
        earlier(false);
      },
    };
    if (!states.has(agent)) {
      states.set(agent, {
        places: [],
        open: false,
        loaded: new Map(),
        first: 0,
        last: -1,
        status: "loading",
        listedAt: 0,
        failedAt: 0,
        earlierWanted: false,
      });
      step((state) => list(teamSessionId, agent, state, untilRef.current));
    } else {
      // The playhead may have moved while the sheet was closed.
      advance(false);
    }
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      stepsRef.current = null;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [teamSessionId, agent]);

  return {
    ...((agent === null ? undefined : views.get(agent)) ?? EMPTY),
    loadEarlier,
  };
}
