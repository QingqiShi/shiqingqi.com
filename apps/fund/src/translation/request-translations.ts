import {
  MAX_CHARACTERS_PER_REQUEST,
  MAX_MAP_CHARACTERS_PER_REQUEST,
  MAX_MAP_TEXTS_PER_REQUEST,
  MAX_TEXTS_PER_REQUEST,
} from "./max-texts-per-request.ts";

export type Entry =
  | { state: "translating" }
  | { state: "translated"; text: string }
  | { state: "failed" };

/** The name of the view whose map a text is part of, or null for any other text. */
type MapOf = string | null;

export const entryKey = (text: string, mapOf: MapOf) =>
  JSON.stringify([mapOf, text]);

/** Every text this page asked for, by `entryKey`, kept until the page reloads, so that a screen opened again shows its translation at once. */
const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let snapshot: ReadonlyMap<string, Entry> = new Map();
let waiting = new Map<MapOf, string[]>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function changed() {
  snapshot = new Map(entries);
  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Every text asked for so far, with its state. A new map after each change, so that React sees the change. */
export function getEntries(): ReadonlyMap<string, Entry> {
  return snapshot;
}

/** Splits the texts into requests within the route's limits. A text longer than the limit goes alone. */
function batches(
  texts: string[],
  [most, mostCharacters]: readonly [texts: number, characters: number],
): string[][] {
  const result: string[][] = [];
  let batch: string[] = [];
  let characters = 0;
  for (const text of texts) {
    if (
      batch.length > 0 &&
      (batch.length === most || characters + text.length > mostCharacters)
    ) {
      result.push(batch);
      batch = [];
      characters = 0;
    }
    batch.push(text);
    characters += text.length;
  }
  if (batch.length > 0) result.push(batch);
  return result;
}

async function send({ texts, mapOf }: Batch) {
  let translations: (string | null)[] = [];
  try {
    const response = await fetch("/api/translations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts, view: mapOf ?? undefined }),
    });
    if (response.ok) {
      const body = (await response.json()) as {
        translations: (string | null)[];
      };
      translations = body.translations;
    }
  } catch {
    // The page keeps the team's own words.
  }
  texts.forEach((text, index) => {
    const translated = translations[index];
    entries.set(
      entryKey(text, mapOf),
      typeof translated === "string"
        ? { state: "translated", text: translated }
        : { state: "failed" },
    );
  });
  changed();
}

/** Requests in flight at most, so that a page with many texts does not start every model call at once. */
const REQUESTS_AT_ONCE = 3;
interface Batch {
  texts: string[];
  mapOf: MapOf;
}
const queued: Batch[] = [];
let inFlight = 0;

function sendNext() {
  while (inFlight < REQUESTS_AT_ONCE && queued.length > 0) {
    const batch = queued.shift();
    if (batch === undefined) return;
    inFlight += 1;
    void send(batch).finally(() => {
      inFlight -= 1;
      sendNext();
    });
  }
}

function flush() {
  flushTimer = null;
  for (const [mapOf, texts] of waiting) {
    const limits =
      mapOf === null
        ? ([MAX_TEXTS_PER_REQUEST, MAX_CHARACTERS_PER_REQUEST] as const)
        : ([
            MAX_MAP_TEXTS_PER_REQUEST,
            MAX_MAP_CHARACTERS_PER_REQUEST,
          ] as const);
    queued.push(
      ...batches(texts, limits).map((batch) => ({ texts: batch, mapOf })),
    );
  }
  waiting = new Map();
  sendNext();
}

/** Asks for the translation of each text that has none and is not on its way, together with the other texts the page asks for in the same moment. A text whose translation failed is asked for again. */
export function requestTranslations(
  texts: readonly { text: string; mapOf: MapOf }[],
) {
  let added = false;
  for (const { text, mapOf } of texts) {
    const key = entryKey(text, mapOf);
    const state = entries.get(key)?.state;
    if (state === "translated" || state === "translating") continue;
    entries.set(key, { state: "translating" });
    waiting.set(mapOf, [...(waiting.get(mapOf) ?? []), text]);
    added = true;
  }
  if (!added) return;
  changed();
  flushTimer ??= setTimeout(flush, 30);
}
