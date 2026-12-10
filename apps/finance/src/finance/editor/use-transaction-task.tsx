"use client";

import { t } from "@tuja/i18n";
import { useSplitViewColumn } from "@tuja/ui/components/navigation-split-view";
import { useSearchParams } from "next/navigation";
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { UnmatchedTransactionNotice } from "../accounts/bank-balance-notice.tsx";
import {
  readNewTransaction,
  type FinanceDestination,
  type NewTransaction,
} from "../navigation/finance-href.ts";
import {
  isOpenedEntry,
  useFinanceNavigator,
} from "../navigation/finance-navigator.ts";
import { useReplica } from "../replica/use-replica.ts";
import { DrawnAfterRest } from "../shell/drawn-after-rest.tsx";
import { PaneSheet } from "../shell/pane-sheet.tsx";
import { focusRow } from "../transactions/focus-row.ts";
import { QuickAddField, useReaderNote } from "../transactions/quick-add.tsx";
import {
  transactionFilters,
  type TransactionKind,
} from "../transactions/transaction-filters.ts";
import { useInstructionChange } from "../transactions/use-instruction-change.tsx";
import { useQuickAddInterpretation } from "../transactions/use-quick-add-interpretation.ts";
import { TransactionEditorSkeleton } from "./transaction-editor-skeleton.tsx";
import {
  TransactionEditor,
  type EditorFocusTarget,
  type EditorHost,
  type EditorSeed,
} from "./transaction-editor.tsx";

/** The screen that a Transaction task opens over. */
export type TransactionTaskContext =
  | { screen: "transactions" }
  /** `account` is the account whose page shows, which a new Transaction starts on. */
  | { screen: "netWorth"; account: string | null }
  /** A screen with no Transaction of its own, such as Analytics. */
  | { screen: "current" };

/** The Transaction editor of a screen, and the ways to open and close it. */
export interface TransactionTask {
  /** The editor of `transactionId`, for the detail column of the screen's `NavigationSplitView`. */
  detail: (transactionId: string) => ReactNode;
  /** The new Transaction of the URL (`?new=`) in a sheet. Put it outside the `NavigationSplitView`. */
  sheet: ReactNode;
  /** Opens a new Transaction, filled in with `seed` when it is given, such as from quick add. */
  openNew: (seed?: EditorSeed) => void;
  /** Opens `transactionId` in the detail column, with focus on `focus` in its editor when it is given. */
  open: (transactionId: string, focus?: EditorFocusTarget) => void;
  /** Closes what is open, and gives focus back to the row of the Transaction that was open. */
  close: () => void;
}

/** The screen under the task with nothing open, with the filters that the URL has now. */
function screenOf(context: TransactionTaskContext): FinanceDestination {
  switch (context.screen) {
    case "transactions":
      return {
        screen: "transactions",
        filters: transactionFilters.parse(
          new URLSearchParams(window.location.search),
        ),
      };
    case "netWorth":
      return { screen: "netWorth", account: context.account };
    case "current":
      return { screen: "current" };
  }
}

/** The Transactions list with `transactionId` open, and the filters of the list when it is the screen. */
function inList(
  context: TransactionTaskContext,
  transactionId: string,
): FinanceDestination {
  const under = screenOf(context);
  return under.screen === "transactions"
    ? { ...under, id: transactionId }
    : { screen: "transactions", id: transactionId };
}

/** The screen with `transactionId` in its detail column: an account's Ledger, or the Transactions list. */
function inDetail(
  context: TransactionTaskContext,
  transactionId: string,
): FinanceDestination {
  const under = screenOf(context);
  return under.screen === "netWorth" && under.account != null
    ? { ...under, tx: transactionId }
    : inList(context, transactionId);
}

/**
 * The host of the Transaction editor on a screen. It shows an existing
 * Transaction in the detail column and a new one in a sheet. From
 * `context`, it decides what each of these does: a save, a save with "add
 * another", a refund, a link to another Transaction, and a close.
 *
 * A close removes the detail column. A save goes back from an entry that
 * `open` made, as the list's own close does, and gives focus back to the
 * Transaction's row. A refund, and a save with "add another" on an existing
 * Transaction, open a new Transaction over the screen. On Net worth, closing
 * that new Transaction comes back to the Transaction it came from. On
 * Transactions, the open Transaction and a new one share one place: a new
 * Transaction replaces the open one, and one close leaves both.
 *
 * Quick add passes its draft through `openNew`. The editor then moves focus
 * to the seed's field, or to the first field the draft leaves empty. In the
 * sheet, a new Transaction that is not a refund has its own quick add line
 * under the heading, and that line has focus while the form is blank. Each
 * reading of the line fills the fields the Member has not touched, and Enter
 * in the line saves the form.
 */
export function useTransactionTask(
  context: TransactionTaskContext,
): TransactionTask {
  const navigator = useFinanceNavigator();
  const params = useSearchParams();
  const newTransaction = readNewTransaction(params);
  const bootstrapped = useReplica((snapshot) => snapshot.bootstrapped);
  const instructionChange = useInstructionChange();
  const [seed, setSeed] = useState<{
    seed: EditorSeed;
    nonce: number;
  } | null>(null);
  const [focusRequest, setFocusRequest] =
    useState<EditorHost["focusRequest"]>(undefined);
  const focusTargetRef = useRef<HTMLElement | null>(null);

  const openId = context.screen === "transactions" ? params.get("id") : null;
  const isOneOpen =
    context.screen === "transactions" &&
    (openId !== null || newTransaction !== null);
  const openOver = isOneOpen ? navigator.replace : navigator.open;
  const accountId = context.screen === "netWorth" ? context.account : null;

  const startNew = (next: NewTransaction, given?: EditorSeed) => {
    setSeed(given ? { seed: given, nonce: Date.now() } : null);
    setFocusRequest(undefined);
    openOver({ ...screenOf(context), newTransaction: next });
  };
  const replaceWith = (to: FinanceDestination) => {
    setSeed(null);
    navigator.replace(to);
  };
  const refund = (transactionId: string) => {
    startNew({ kind: "expense", refundOf: transactionId });
  };

  const closeSheet = () => {
    setSeed(null);
    navigator.close({ screen: "current" });
  };
  const hasQuickAdd = newTransaction?.refundOf == null;
  const isQuickAddFocused =
    hasQuickAdd && seed === null && focusRequest === undefined;
  const sheetHost: EditorHost = {
    focusRequest:
      focusRequest ??
      (seed
        ? {
            target:
              seed.seed.focus ??
              (seed.seed.draft.amountText === "" ? "amount" : "category"),
            nonce: seed.nonce,
          }
        : isQuickAddFocused
          ? null
          : undefined),
    focusTargetRef,
    close: closeSheet,
    afterSave: (_, andNew) => {
      if (!andNew) closeSheet();
    },
    openTransaction: (transactionId) => {
      replaceWith(inList(context, transactionId));
    },
    refund,
    watchCorrection: instructionChange.watch,
  };

  const detailHost = (
    transactionId: string,
    columnClose: (() => void) | null,
  ): EditorHost => {
    const close =
      columnClose ??
      (() => {
        navigator.close(screenOf(context));
      });
    return {
      focusRequest,
      close,
      afterSave: (_, andNew) => {
        if (andNew) {
          startNew({ kind: "expense" });
        } else if (isOpenedEntry()) {
          navigator.close(screenOf(context));
          focusRow(transactionId);
        } else {
          close();
        }
      },
      openTransaction: (otherId) => {
        replaceWith(inDetail(context, otherId));
      },
      refund,
      watchCorrection: instructionChange.watch,
    };
  };

  return {
    detail: (transactionId) => (
      <TaskDetail
        transactionId={transactionId}
        accountId={accountId}
        isReady={bootstrapped}
        hostOf={detailHost}
      />
    ),
    sheet: (
      <>
        <PaneSheet
          isOpen={newTransaction !== null}
          onClose={closeSheet}
          label={t({ en: "New transaction", zh: "新建交易" })}
          initialFocusRef={focusTargetRef}
        >
          {newTransaction !== null && bootstrapped ? (
            <NewTransactionEditor
              key={`${newTransaction.kind}-${newTransaction.refundOf ?? ""}-${accountId ?? ""}-${String(seed?.nonce ?? 0)}`}
              kind={newTransaction.kind}
              refundOfId={newTransaction.refundOf}
              accountId={accountId}
              seed={seed?.seed}
              hasQuickAdd={hasQuickAdd}
              quickAddFocusRef={isQuickAddFocused ? focusTargetRef : undefined}
              host={sheetHost}
            />
          ) : null}
        </PaneSheet>
        {instructionChange.sheet}
      </>
    ),
    openNew: (given) => {
      startNew({ kind: given?.draft.kind ?? "expense" }, given);
    },
    open: (transactionId, focus) => {
      setFocusRequest((previous) =>
        focus === undefined
          ? undefined
          : { target: focus, nonce: (previous?.nonce ?? 0) + 1 },
      );
      if (openId !== transactionId) openOver(inDetail(context, transactionId));
    },
    close: () => {
      setSeed(null);
      navigator.close(screenOf(context));
      if (openId !== null) focusRow(openId);
    },
  };
}

interface NewTransactionEditorProps {
  kind: TransactionKind;
  refundOfId: string | null | undefined;
  accountId: string | null;
  seed: EditorSeed | undefined;
  hasQuickAdd: boolean;
  /** Gives the quick add line focus when it mounts. */
  quickAddFocusRef: RefObject<HTMLElement | null> | undefined;
  host: EditorHost;
}

/** The editor of a new Transaction, with the quick add line whose readings fill it. */
function NewTransactionEditor({
  kind,
  refundOfId,
  accountId,
  seed,
  hasQuickAdd,
  quickAddFocusRef,
  host,
}: NewTransactionEditorProps) {
  const [text, setText] = useState("");
  const reading = useQuickAddInterpretation(text);
  const note = useReaderNote(reading.interpretation);
  const reads = t({ en: "Reading…", zh: "识别中…" });
  return (
    <TransactionEditor
      transactionId={null}
      initialKind={kind}
      refundOfId={refundOfId}
      initialAccountId={accountId}
      seed={seed}
      interpretation={hasQuickAdd ? reading.interpretation : null}
      lead={
        hasQuickAdd ? (
          <QuickAddField
            text={text}
            onTextChange={setText}
            reading={reading}
            status={
              reading.isCurrent
                ? note
                : [note, reads].filter((part) => part !== "").join(" · ")
            }
            focusTargetRef={quickAddFocusRef}
            onEnter={(input) => {
              input.form?.requestSubmit();
            }}
          />
        ) : null
      }
      host={{
        ...host,
        afterSave: (transactionId, andNew) => {
          setText("");
          host.afterSave(transactionId, andNew);
        },
      }}
    />
  );
}

/** The new Transaction sheet of a screen with no Transaction of its own, such as Analytics. */
export function NewTransactionTask() {
  return useTransactionTask({ screen: "current" }).sheet;
}

interface TaskDetailProps {
  transactionId: string;
  /** The account whose Ledger opened the Transaction, for the bank's notice. */
  accountId: string | null;
  isReady: boolean;
  hostOf: (
    transactionId: string,
    columnClose: (() => void) | null,
  ) => EditorHost;
}

/**
 * A Transaction in the detail column. In a sheet, the skeleton shows first.
 * The editor renders afterwards, in a deferred render of its own, and fades
 * in. The editor is the slowest part to render, so the skeleton lets the
 * sheet start lifting out of its row at once.
 */
function TaskDetail({
  transactionId,
  accountId,
  isReady,
  hostOf,
}: TaskDetailProps) {
  const column = useSplitViewColumn();
  const host = hostOf(transactionId, column?.close ?? null);
  return (
    <DrawnAfterRest
      isImmediate={column?.presentation !== "sheet"}
      skeleton={<TransactionEditorSkeleton />}
    >
      {isReady ? (
        <TransactionEditor
          key={transactionId}
          transactionId={transactionId}
          notice={
            accountId === null ? null : (
              <UnmatchedTransactionNotice
                accountId={accountId}
                transactionId={transactionId}
                onDeleted={host.close}
              />
            )
          }
          host={host}
        />
      ) : null}
    </DrawnAfterRest>
  );
}
