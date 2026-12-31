import { z } from "zod";
import { FIRST_PARTY_PROJECT_ID } from "#src/projects/first-party-project-id.ts";

const STORAGE_KEY = "agents:drafts";

const labelSchema = z.object({ en: z.string(), zh: z.string() });

const draftSchema = z.object({
  /** A draft without one is from before anyone could sign up. */
  projectId: z.string().default(FIRST_PARTY_PROJECT_ID),
  agentId: z.string(),
  agentName: labelSchema,
  key: z.string(),
  title: labelSchema,
  before: z.string(),
  after: z.string(),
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

type PartOfProject = Pick<Draft, "projectId" | "agentId" | "key">;

function isOf(draft: Draft, { projectId, agentId, key }: PartOfProject) {
  return (
    draft.projectId === projectId &&
    draft.agentId === agentId &&
    draft.key === key
  );
}

/** The unsaved changes of everyone who uses this browser. Show and save only those of the project that is signed in. */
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
  removeProject: (projectId: string) => {
    set(draftStore.read().filter((each) => each.projectId !== projectId));
  },
  removeAgent: (projectId: string, agentId: string) => {
    set(
      draftStore
        .read()
        .filter(
          (each) => each.projectId !== projectId || each.agentId !== agentId,
        ),
    );
  },
  remove: (draft: PartOfProject) => {
    set(draftStore.read().filter((each) => !isOf(each, draft)));
  },
};
