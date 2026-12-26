import { z } from "zod";

const STORAGE_KEY = "agents:drafts";

const labelSchema = z.object({ en: z.string(), zh: z.string() });

const draftSchema = z.object({
  agentId: z.string(),
  agentName: labelSchema,
  key: z.string(),
  title: labelSchema,
  before: z.string(),
  after: z.string(),
  /** Whether `after` is the value in the code, so that saving it removes the edit. */
  isOriginal: z.boolean(),
});

/** A change that the user has not saved yet. */
export type Draft = z.infer<typeof draftSchema>;

const NONE: readonly Draft[] = [];

let drafts: readonly Draft[] | null = null;
const listeners = new Set<() => void>();

function load(): readonly Draft[] {
  try {
    return z
      .array(draftSchema)
      .parse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]"));
  } catch {
    return NONE;
  }
}

function set(next: readonly Draft[]) {
  drafts = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Without storage, the drafts last until the page reloads.
  }
  for (const listener of listeners) listener();
}

function isOf(draft: Draft, { agentId, key }: Pick<Draft, "agentId" | "key">) {
  return draft.agentId === agentId && draft.key === key;
}

/** The user's unsaved changes of every agent, kept in the browser. */
export const draftStore = {
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  read: (): readonly Draft[] => (drafts ??= load()),
  readOnServer: () => NONE,
  /** Keeps the change in place of an earlier one of the same part. One that changes nothing is dropped. */
  put: (draft: Draft) => {
    const now = draftStore.read();
    const index = now.findIndex((each) => isOf(each, draft));
    if (draft.after === draft.before) {
      draftStore.remove(draft);
    } else if (index === -1) {
      set([...now, draft]);
    } else {
      set(now.with(index, draft));
    }
  },
  remove: (draft: Pick<Draft, "agentId" | "key">) => {
    set(draftStore.read().filter((each) => !isOf(each, draft)));
  },
};
