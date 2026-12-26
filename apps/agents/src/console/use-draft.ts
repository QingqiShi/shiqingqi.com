import { useSyncExternalStore } from "react";
import { draftStore, type Draft } from "./draft-store.ts";
import type { EditablePart } from "./editable-part.ts";

export function useDrafts(): readonly Draft[] {
  return useSyncExternalStore(
    draftStore.subscribe,
    draftStore.read,
    draftStore.readOnServer,
  );
}

/** The part's value with the user's unsaved change, and a way to change it. */
export function useDraft({
  original,
  current,
  ...part
}: EditablePart): [string, (value: string) => void] {
  const draft = useDrafts().find(
    ({ agentId, key }) => agentId === part.agentId && key === part.key,
  );
  return [
    draft?.after ?? current,
    (value) => {
      draftStore.put({
        ...part,
        before: current,
        after: value,
        isOriginal: value === original,
      });
    },
  ];
}
