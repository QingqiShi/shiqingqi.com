import { t } from "@tuja/i18n";
import { useToast } from "@tuja/ui/components/toast-provider";
import { applyWithUndo } from "../replica/apply-with-undo.ts";
import type { LocalMutationInput } from "../replica/create-replica-store.ts";
import { useReplicaStore } from "../replica/use-replica-store.ts";
import type { Mutation } from "../sync/mutation-schema.ts";

export interface UndoableToast {
  /** What happened, such as "4 balances updated". */
  message: string;
}

/**
 * Applies a batch of mutations to the Replica and shows a toast whose Undo
 * reverts the whole batch. When a mutation is refused, it reverts the ones
 * applied before it and throws, as `applyLocal` does.
 */
export function useUndoableMutations() {
  const store = useReplicaStore();
  const showToast = useToast();
  const undoLabel = t({ en: "Undo", zh: "撤销" });
  const undoFailed = t({
    en: "Couldn't undo. The data changed in the meantime.",
    zh: "无法撤销，数据已在此期间被更改。",
  });

  return (
    inputs: readonly LocalMutationInput[],
    { message }: UndoableToast,
  ): Mutation[] => {
    const { mutations, undo } = applyWithUndo(store, inputs);
    showToast({
      message,
      action:
        undo && undo.length > 0
          ? {
              label: undoLabel,
              onAction: () => {
                try {
                  applyWithUndo(store, undo);
                } catch {
                  showToast({ message: undoFailed });
                }
              },
            }
          : undefined,
    });
    return mutations;
  };
}
