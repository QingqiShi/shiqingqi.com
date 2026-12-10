import { t } from "@tuja/i18n";
import {
  useToast,
  type ToastOptions,
} from "@tuja/ui/components/toast-provider";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { refreshAfterSave } from "../shell/refresh-after-save.ts";
import type { TodoOp, TodoRows } from "./patch-row.ts";

interface PendingOp {
  key: number;
  op: TodoOp;
}

export type RunTodoOp = (
  op: TodoOp,
  request: () => Promise<unknown>,
  denialToast?: (error: unknown, retry: () => void) => ToastOptions,
) => void;

/**
 * Makes the function that runs a change: it shows the change at once and sends
 * the requests one at a time, in the order of the changes. When the server
 * denies a change, that change is dropped and the later ones stay. `onDenied`
 * gets a function that tries the change again.
 */
function createOpRunner(
  setPending: Dispatch<SetStateAction<readonly PendingOp[]>>,
  setConfirmed: Dispatch<SetStateAction<TodoRows>>,
  setSavedAt: Dispatch<SetStateAction<number>>,
) {
  let nextKey = 0;
  let queue = Promise.resolve();
  function runOp(
    op: TodoOp,
    request: () => Promise<unknown>,
    onSent: (save: Promise<unknown>) => void,
    onDenied: (error: unknown, retry: () => void) => void,
  ) {
    const key = nextKey;
    nextKey += 1;
    const settle = () => {
      setPending((list) => list.filter((entry) => entry.key !== key));
    };
    setPending((list) => [...list, { key, op }]);
    queue = queue.then(request).then(
      () => {
        setSavedAt(Date.now());
        setConfirmed((rows) => op(rows));
        settle();
      },
      (error: unknown) => {
        settle();
        onDenied(error, () => {
          runOp(op, request, onSent, onDenied);
        });
      },
    );
    onSent(queue);
  }
  return runOp;
}

export function useOptimisticTodos({
  todos,
  renderedAt,
  refreshesOnLeave,
}: {
  todos: TodoRows;
  renderedAt: number;
  refreshesOnLeave: boolean;
}) {
  const showToast = useToast();
  const router = useRouter();
  const [seenTodos, setSeenTodos] = useState(todos);
  const [confirmed, setConfirmed] = useState(todos);
  const [savedAt, setSavedAt] = useState(0);
  const [pending, setPending] = useState<readonly PendingOp[]>([]);
  const [runOp] = useState(() =>
    createOpRunner(setPending, setConfirmed, setSavedAt),
  );
  const lastSaveRef = useRef<Promise<unknown> | null>(null);

  useEffect(
    () => () => {
      if (lastSaveRef.current === null) return;
      refreshAfterSave(lastSaveRef.current, () => {
        router.refresh();
      });
    },
    [router],
  );

  function clearCachedPagesAfter(save: Promise<unknown>) {
    if (refreshesOnLeave) {
      lastSaveRef.current = save;
      return;
    }
    refreshAfterSave(save, () => {
      router.refresh();
    });
  }

  // New rows from the server replace the list, and the changes that the server
  // does not know of yet stay on top. A refresh that started before the last
  // save can arrive after it, with rows older than the list, so those rows do
  // not replace it. The server and browser clocks can differ, and the only
  // result is that a replacement comes late.
  if (seenTodos !== todos) {
    setSeenTodos(todos);
    if (renderedAt >= savedAt) setConfirmed(todos);
  }

  const copy = {
    failed: t({
      en: "That did not save, so it is back as it was.",
      zh: "没有保存成功，已恢复原样。",
    }),
    retry: t({ en: "Try again", zh: "重试" }),
  };

  function run(
    op: TodoOp,
    request: () => Promise<unknown>,
    denialToast?: (error: unknown, retry: () => void) => ToastOptions,
  ) {
    runOp(op, request, clearCachedPagesAfter, (error, retry) => {
      showToast(
        denialToast?.(error, retry) ?? {
          message: copy.failed,
          action: { label: copy.retry, onAction: retry },
        },
      );
    });
  }

  const rows = pending.reduce<TodoRows>((list, { op }) => op(list), confirmed);

  return { rows, run };
}
