import { useSyncExternalStore } from "react";
import { z } from "zod";
import { loadGoogleMaps } from "./load-google-maps.ts";
import { PLACE_CATEGORIES, placeCategory } from "./place-category.ts";

// Google's Places policy lets a client keep a place's coordinates, and
// nothing else it returns, so the stored category is our own word for it.
const placeLookupSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  category: z.enum(PLACE_CATEGORIES),
});

type PlaceLookup = z.infer<typeof placeLookupSchema>;

/** Where Google is with one query. */
export type PlaceStatus =
  | { kind: "pending" }
  | { kind: "found"; place: PlaceLookup }
  | { kind: "missing" }
  | { kind: "failed" };

const storedSchema = z.object({
  at: z.number(),
  place: placeLookupSchema.nullable(),
});

const DAY_MS = 24 * 60 * 60 * 1000;
// Google lets a client keep the coordinates of a place for 30 days at most.
const FOUND_FOR_MS = 30 * DAY_MS;
const MISSING_FOR_MS = DAY_MS;
const MAX_RUNNING = 6;
const SEARCH_TIME_LIMIT_MS = 10_000;
const STORAGE_PREFIX = "trip-place:";

const PENDING: PlaceStatus = { kind: "pending" };
const MISSING: PlaceStatus = { kind: "missing" };
const FAILED: PlaceStatus = { kind: "failed" };

/** Every query that has an answer; a query that is not here is pending. */
let statuses: ReadonlyMap<string, PlaceStatus> = new Map();
let statusOf = (query: string) => statuses.get(query) ?? PENDING;
/** Answers not yet published, and failures to forget (`undefined`). */
const unpublished = new Map<string, PlaceStatus | undefined>();
let frame: number | null = null;
const listeners = new Set<() => void>();
/** The queries waiting for a request, and those on their way. */
const queue: string[] = [];
const pending = new Set<string>();
/** Failed queries asked again since the page loaded or came back online. */
const retried = new Set<string>();
let isStarted = false;

function flush() {
  if (frame !== null) cancelAnimationFrame(frame);
  frame = null;
  if (unpublished.size === 0) return;
  const next = new Map(statuses);
  for (const [query, status] of unpublished) {
    if (status) next.set(query, status);
    else next.delete(query);
  }
  unpublished.clear();
  statuses = next;
  statusOf = (query: string) => next.get(query) ?? PENDING;
  for (const listener of listeners) listener();
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** The stored answer while it is fresh. A stale or broken one is removed. */
function freshStored(key: string): PlaceLookup | null | undefined {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return undefined;
    const stored = storedSchema.safeParse(parseJson(raw));
    if (stored.success) {
      const keepFor = stored.data.place ? FOUND_FOR_MS : MISSING_FOR_MS;
      if (Date.now() - stored.data.at < keepFor) return stored.data.place;
    }
    window.localStorage.removeItem(key);
  } catch {
    // Storage is blocked: nothing is stored.
  }
  return undefined;
}

function store(query: string, place: PlaceLookup | null) {
  try {
    window.localStorage.setItem(
      STORAGE_PREFIX + query,
      JSON.stringify({ at: Date.now(), place }),
    );
  } catch {
    // Storage is blocked or full. The answer stays for this visit only.
  }
}

/**
 * Once per page load: removes every stale entry, also of places that are no
 * longer in the trip, and lets each failed query be asked once more after
 * the browser comes back online.
 */
function start() {
  if (isStarted) return;
  isStarted = true;
  window.addEventListener("online", () => {
    retried.clear();
  });
  try {
    const keys = Array.from(
      { length: window.localStorage.length },
      (_, index) => window.localStorage.key(index),
    );
    for (const key of keys) {
      if (key?.startsWith(STORAGE_PREFIX)) freshStored(key);
    }
  } catch {
    // Storage is blocked: there is nothing stored to remove.
  }
}

// On a slow connection one search that never answers would hold the first
// view of the map, which waits for every answer.
function withTimeLimit<T>(work: Promise<T>): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_resolve, reject) => {
      setTimeout(() => {
        reject(new Error("The place search took too long."));
      }, SEARCH_TIME_LIMIT_MS);
    }),
  ]);
}

async function search(query: string): Promise<PlaceLookup | null> {
  await loadGoogleMaps();
  const { Place } = await google.maps.importLibrary("places");
  const { places } = await Place.searchByText({
    textQuery: query,
    fields: ["location", "primaryType", "types"],
    maxResultCount: 1,
  });
  const place = places.at(0);
  const location = place?.location;
  if (!place || !location) return null;
  return {
    lat: location.lat(),
    lng: location.lng(),
    category: placeCategory(place.primaryType ?? null, place.types ?? []),
  };
}

function pump() {
  while (pending.size - queue.length < MAX_RUNNING) {
    const query = queue.shift();
    if (query === undefined) return;
    void withTimeLimit(search(query))
      .then(
        (place): PlaceStatus => {
          store(query, place);
          return place ? { kind: "found", place } : MISSING;
        },
        () => FAILED,
      )
      .then((status) => {
        pending.delete(query);
        unpublished.set(query, status);
        // Answers come in one by one: one render per frame takes them all.
        frame ??= requestAnimationFrame(flush);
        pump();
      });
  }
}

/**
 * Asks Google where each query is, once per query: a stored answer that is
 * still fresh is used instead, and a query already on its way is not asked
 * again. A failed query is asked again once per page load, and once more
 * after the browser comes back online. The queries go ahead of those still
 * waiting from an earlier call, in the order given.
 */
export function requestPlaceLookups(queries: Iterable<string>) {
  start();
  flush();
  const toAsk: string[] = [];
  for (const query of queries) {
    if (pending.has(query)) {
      const waiting = queue.indexOf(query);
      if (waiting !== -1) {
        queue.splice(waiting, 1);
        toAsk.push(query);
      }
      continue;
    }
    const status = statuses.get(query);
    if (status?.kind === "failed") {
      if (retried.has(query)) continue;
      retried.add(query);
      unpublished.set(query, undefined);
    } else if (status) {
      continue;
    } else {
      const stored = freshStored(STORAGE_PREFIX + query);
      if (stored !== undefined) {
        unpublished.set(
          query,
          stored ? { kind: "found", place: stored } : MISSING,
        );
        continue;
      }
    }
    pending.add(query);
    toAsk.push(query);
  }
  queue.unshift(...toAsk);
  flush();
  pump();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const pendingOnServer = () => PENDING;

/** Where Google is with each query that any map asked about. */
export function usePlaceStatusOf(): (query: string) => PlaceStatus {
  return useSyncExternalStore(
    subscribe,
    () => statusOf,
    () => pendingOnServer,
  );
}
