import { t } from "@tuja/i18n";
import type { ToastAction } from "@tuja/ui/components/toast";
import { useToast } from "@tuja/ui/components/toast-provider";
import { applyAll } from "../replica/apply-with-undo.ts";
import type { LocalMutationInput } from "../replica/create-replica-store.ts";
import { useReplicaStore } from "../replica/use-replica-store.ts";

/** Shows a toast whose Undo button applies `undo`. When `undo` is empty, the toast has no Undo button. */
export function useUndoToast() {
  const store = useReplicaStore();
  const showToast = useToast();
  const undoLabel = t({ en: "Undo", zh: "撤销" });

  return (
    message: string,
    undo: readonly LocalMutationInput[],
    secondAction?: ToastAction,
  ) => {
    showToast({
      message,
      secondAction,
      action:
        undo.length === 0
          ? undefined
          : {
              label: undoLabel,
              onAction: () => {
                try {
                  applyAll(store, undo);
                } catch {
                  // The row has changed again since, so there is nothing left to undo.
                }
              },
            },
    });
  };
}
