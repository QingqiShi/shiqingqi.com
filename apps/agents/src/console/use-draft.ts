import { useSyncExternalStore } from "react";
import { useProjectId } from "#src/projects/project-provider.tsx";
import { draftStore, type Draft } from "./draft-store.ts";
import type { EditablePart } from "./editable-part.ts";

/** The unsaved changes of the project that the page shows. */
export function useDrafts(): readonly Draft[] {
  const projectId = useProjectId();
  const drafts = useSyncExternalStore(
    draftStore.subscribe,
    draftStore.read,
    draftStore.readOnServer,
  );
  return drafts.filter((draft) => draft.projectId === projectId);
}

/** The part's value with the user's unsaved change, and a way to change it. */
export function useDraft({
  current,
  ...part
}: EditablePart): [string, (value: string) => void] {
  const projectId = useProjectId();
  const draft = useDrafts().find(
    ({ agentId, key }) => agentId === part.agentId && key === part.key,
  );
  return [
    draft?.after ?? current,
    (value) => {
      draftStore.put({
        ...part,
        projectId,
        before: current,
        after: value,
      });
    },
  ];
}
