import { ToolDenied } from "../agent-tool.ts";

/** Where one event is, as the run last saw it. */
export interface EventRef {
  calendarKey: string;
  url: string;
  /** The version the run saw; a write sends it, so a change since then is denied. */
  etag: string | null;
  title: string;
  /** The start of one occurrence of a repeating event, which gets an id of its own. */
  occurrence?: number;
}

/** Names one event, or one occurrence of a repeating event, across reads of the calendar. */
export function eventKey(ref: Pick<EventRef, "url" | "occurrence">) {
  return ref.occurrence === undefined
    ? ref.url
    : `${ref.url}#${String(ref.occurrence)}`;
}

/** The `occurrence` of an event in a calendar object: the event's start when the object repeats, otherwise undefined. */
export function occurrenceOf(objectRepeats: boolean, event: { start: number }) {
  return objectRepeats ? event.start : undefined;
}

const HANDLE = /^e[1-9]\d*$/;

/**
 * The short ids, such as `e3`, that stand for calendar events in one agent
 * run. Only the run's own list and create tools make them, so a tool never
 * changes an event that the run did not see, and an id from another run
 * means nothing here.
 */
export class EventHandles {
  readonly #refs = new Map<string, EventRef>();
  readonly #idOfKey = new Map<string, string>();
  /** Why an id stopped working. */
  readonly #gone = new Map<string, string>();
  #next = 1;

  /** The id of the event at this URL, or of one occurrence of it. An event that is listed again keeps its id, and its ref is replaced by the newer one. */
  register(ref: EventRef): string {
    const key = eventKey(ref);
    const known = this.#idOfKey.get(key);
    if (known) {
      this.#refs.set(known, ref);
      this.#gone.delete(known);
      return known;
    }
    const id = `e${String(this.#next)}`;
    this.#next += 1;
    this.#refs.set(id, ref);
    this.#idOfKey.set(key, id);
    return id;
  }

  /** The `eventKey` of an id the run made, also after the id stopped working; undefined for any other id. */
  keyOfId(id: string): string | undefined {
    for (const [key, known] of this.#idOfKey) {
      if (known === id) return key;
    }
    return undefined;
  }

  get(id: string): EventRef {
    const gone = this.#gone.get(id);
    if (gone) throw new ToolDenied(`Event ${id}: ${gone}`);
    const ref = HANDLE.test(id) ? this.#refs.get(id) : undefined;
    if (!ref) {
      throw new ToolDenied(
        `Unknown event id "${id}". Use the ids that list_events or create_event gave in this run.`,
      );
    }
    return ref;
  }

  update(id: string, change: Partial<Omit<EventRef, "url">>) {
    this.#refs.set(id, { ...this.get(id), ...change });
  }

  /** Makes the id fail with `why` as the reason, until a list finds the event again. */
  forget(id: string, why: string) {
    this.#refs.delete(id);
    this.#gone.set(id, why);
  }
}
