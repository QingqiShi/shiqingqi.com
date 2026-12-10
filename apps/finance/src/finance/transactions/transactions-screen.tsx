"use client";

import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { NavigationSplitView } from "@tuja/ui/components/navigation-split-view";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Skeleton } from "@tuja/ui/components/skeleton";
import { TextField } from "@tuja/ui/components/text-field";
import type { ToastAction } from "@tuja/ui/components/toast";
import { flex } from "@tuja/ui/primitives/flex.stylex";
import { plainList } from "@tuja/ui/primitives/layout.stylex";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier } from "@tuja/ui/primitives/type.stylex";
import { rhythm } from "@tuja/ui/tokens.stylex";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { useListRef } from "react-window";
import { useBaseCurrency } from "../accounts/use-base-currency.ts";
import { useHouseholdToday } from "../accounts/use-household-today.ts";
import { formatMoney } from "../domain/money/format-money.ts";
import type { EditorFocusTarget } from "../editor/transaction-editor.tsx";
import { unconfirmMutations } from "../editor/unconfirm-mutations.ts";
import { useTransactionTask } from "../editor/use-transaction-task.tsx";
import { ColumnLink, useColumnReplace } from "../navigation/column-link.tsx";
import { applyAll } from "../replica/apply-with-undo.ts";
import type { LocalMutationInput } from "../replica/create-replica-store.ts";
import { useReplicaStore } from "../replica/use-replica-store.ts";
import { useReplica } from "../replica/use-replica.ts";
import { FinanceAddButton } from "../shell/finance-add-button.tsx";
import { useIsWideLayout } from "../shell/use-is-wide-layout.ts";
import { useUndoToast } from "../shell/use-undo-toast.ts";
import { liveRowSelectors } from "../store/live-row-selectors.ts";
import { selectEntriesByTransaction } from "../store/select-entries-by-transaction.ts";
import { selectTagIdsByTransaction } from "../store/select-tag-ids-by-transaction.ts";
import { selectTransactionAmounts } from "../store/select-transaction-amounts.ts";
import { selectTransactionsByDateDesc } from "../store/select-transactions-by-date-desc.ts";
import type { TransactionRow } from "../sync/row-schemas.ts";
import { buildTransactionList } from "./build-transaction-list.ts";
import { focusRow } from "./focus-row.ts";
import { QuickAdd } from "./quick-add.tsx";
import { selectQueueCounts } from "./select-queue-counts.ts";
import { selectReviewIds } from "./select-review-ids.ts";
import { TransactionFilterBar } from "./transaction-filter-bar.tsx";
import {
  MAX_QUERY_LENGTH,
  transactionFilters,
  type TransactionFilters,
} from "./transaction-filters.ts";
import type { TransactionRowActions } from "./transaction-list-row.tsx";
import { TransactionList } from "./transaction-list.tsx";
import { useInstructionChange } from "./use-instruction-change.tsx";
import { useListShortcuts } from "./use-list-shortcuts.ts";
import { useTransactionLookups } from "./use-transaction-lookups.ts";
import { useTransactionsUrl } from "./use-transactions-url.ts";

/**
 * The Transactions screen: quick add, search and filters above a virtualised
 * day-grouped list. The open Transaction (`?id=`) shows in the next column,
 * or covers the list when the two do not fit side by side. A new Transaction
 * (`?new=`) is a task, so it opens in a sheet. Every filter and the
 * selection are in the URL.
 */
export function TransactionsScreen() {
  const locale = useLocale();
  const url = useTransactionsUrl();
  const store = useReplicaStore();
  const showUndoToast = useUndoToast();
  const isWide = useIsWideLayout();
  const instructionChange = useInstructionChange();
  const replace = useColumnReplace();
  const task = useTransactionTask({ screen: "transactions" });

  const bootstrapped = useReplica((snapshot) => snapshot.bootstrapped);
  const rows = useReplica(selectTransactionsByDateDesc);
  const entriesByTransaction = useReplica(selectEntriesByTransaction);
  const amounts = useReplica(selectTransactionAmounts);
  const tagIdsByTransaction = useReplica(selectTagIdsByTransaction);
  const lookups = useTransactionLookups();
  const pendingKeys = useReplica((snapshot) => snapshot.pendingKeys);
  const members = useReplica(liveRowSelectors.members);
  const accounts = useReplica(liveRowSelectors.accounts);
  const accountGroups = useReplica(liveRowSelectors.accountGroups);
  const categories = useReplica(liveRowSelectors.categories);
  const counts = useReplica(selectQueueCounts);
  const reviewIds = useReplica(selectReviewIds);

  const baseCurrency = useBaseCurrency();
  const today = useHouseholdToday();

  const [query, setQuery] = useState(url.filters.query);
  // Do not copy `?q=` from `url.filters` on each change: Next delivers it one
  // render late, and the old value would overwrite the text while an IME is
  // composing.
  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      setQuery(transactionFilters.parse(params).query);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, []);
  const filters = { ...url.filters, query };
  const deferredFilters = useDeferredValue(filters);
  const list = buildTransactionList(
    {
      rows,
      entriesByTransaction,
      amounts,
      accountById: lookups.accountById,
      tagIdsByTransaction,
      categoryDescendantsById: lookups.categoryDescendantsById,
      reviewIds,
      baseCurrency,
    },
    deferredFilters,
    { today },
  );
  let spent = 0;
  for (const item of list.items) {
    if (item.type === "day") spent += item.expenseMinor;
  }
  const summary = { count: list.transactions.length, spent };

  const categoriesByKind = {
    expense: categories.filter(
      (category) => category.kind === "expense" && category.archivedAt === null,
    ),
    income: categories.filter(
      (category) => category.kind === "income" && category.archivedAt === null,
    ),
  };

  const [cursorId, setCursorId] = useState<string | null>(null);
  const listRef = useListRef(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const toastConfirmed = t({ en: "Confirmed", zh: "已确认" });
  const toastSkipped = t({ en: "Skipped", zh: "已跳过" });
  const toastReviewed = t({ en: "Marked as reviewed", zh: "已标记为已审核" });
  const toastDeleted = t({ en: "Deleted", zh: "已删除" });

  const applyWithUndo = (
    mutations: readonly LocalMutationInput[],
    message: string,
    undo: readonly LocalMutationInput[],
    offerInstructionChange?: () => ToastAction | undefined,
  ) => {
    try {
      applyAll(store, mutations);
    } catch {
      return;
    }
    showUndoToast(message, undo, offerInstructionChange?.());
  };

  const reviewPatch = (row: TransactionRow, categoryId?: string) => ({
    mutation: {
      name: "updateTransaction" as const,
      args: {
        id: row.id,
        patch: { needsReview: false, ...(categoryId ? { categoryId } : {}) },
      },
    },
    undo: {
      name: "updateTransaction" as const,
      args: {
        id: row.id,
        patch: {
          needsReview: true,
          ...(categoryId ? { categoryId: row.categoryId } : {}),
        },
      },
    },
  });

  const rowActions: TransactionRowActions = {
    hrefFor: (id) => url.hrefOf(id),
    onOpen: (id) => {
      setCursorId(id);
      task.open(id);
    },
    onConfirm: (row) => {
      applyWithUndo(
        [{ name: "confirmExpected", args: { id: row.id } }],
        toastConfirmed,
        unconfirmMutations({
          transaction: row,
          entries: entriesByTransaction.get(row.id) ?? [],
          tagIds: tagIdsByTransaction.get(row.id) ?? [],
          createId: () => crypto.randomUUID(),
        }),
      );
    },
    onSkip: (row) => {
      applyWithUndo(
        [{ name: "skipExpected", args: { id: row.id } }],
        toastSkipped,
        [{ name: "restoreTransaction", args: { id: row.id } }],
      );
    },
    onLooksRight: (row) => {
      const { mutation, undo } = reviewPatch(row);
      applyWithUndo([mutation], toastReviewed, [undo]);
    },
    onRecategorise: (row, categoryId) => {
      const offerInstructionChange = instructionChange.watch(row.id);
      const { mutation, undo } = reviewPatch(row, categoryId);
      applyWithUndo([mutation], toastReviewed, [undo], offerInstructionChange);
    },
  };

  const cursorIndex = () => {
    const id = cursorId ?? url.selectedId;
    if (id === null) return -1;
    return list.transactions.findIndex((row) => row.id === id);
  };

  const moveCursor = (step: 1 | -1) => {
    if (list.transactions.length === 0) return;
    const current = cursorIndex();
    const next = Math.min(
      list.transactions.length - 1,
      Math.max(0, current === -1 ? 0 : current + step),
    );
    const row = list.transactions[next];
    setCursorId(row.id);
    const itemIndex = list.indexById.get(row.id) ?? 0;
    listRef.current?.scrollToRow({ index: itemIndex });
    focusRow(row.id);
    if (url.selectedId !== null) url.open(row.id);
  };

  const target = () => {
    const id = cursorId ?? url.selectedId;
    return id === null
      ? undefined
      : list.transactions.find((row) => row.id === id);
  };

  const openWithFocus = (focus: EditorFocusTarget) => {
    const row = target();
    if (row) task.open(row.id, focus);
  };

  useListShortcuts({
    onSearch: () => {
      searchRef.current?.focus();
      searchRef.current?.select();
    },
    onMove: moveCursor,
    onOpen: () => {
      openWithFocus("amount");
    },
    onCategory: () => {
      openWithFocus("category");
    },
    onDelete: () => {
      const row = target();
      if (!row) return;
      const index = list.transactions.indexOf(row);
      const next =
        list.transactions.at(index + 1) ?? list.transactions.at(index - 1);
      applyWithUndo(
        [
          row.status === "expected"
            ? { name: "skipExpected", args: { id: row.id } }
            : { name: "deleteTransaction", args: { id: row.id } },
        ],
        row.status === "expected" ? toastSkipped : toastDeleted,
        [{ name: "restoreTransaction", args: { id: row.id } }],
      );
      if (url.selectedId === row.id) url.close();
      if (next && next.id !== row.id) {
        setCursorId(next.id);
        focusRow(next.id);
      }
    },
    onClose: () => {
      if (url.isOpen) task.close();
    },
  });

  const setFilters = (next: TransactionFilters) => {
    url.setFilters(next);
  };

  const listLabel = t({ en: "Transactions by day", zh: "按日分组的交易" });
  const master = (
    <div css={stack.group}>
      <div css={stack.item}>
        <PageHeader
          size="sm"
          title={t({ en: "Transactions", zh: "交易" })}
          description={
            bootstrapped ? (
              <span css={typeModifier.numeric}>
                {`${new Intl.NumberFormat(locale).format(summary.count)} ${t({
                  en: "transactions",
                  zh: "笔交易",
                })} · ${formatMoney(Math.abs(summary.spent), baseCurrency, locale)} ${t(
                  { en: "spent", zh: "支出" },
                )}`}
              </span>
            ) : null
          }
        />
        {bootstrapped ? <QuickAdd onNeedsEditor={task.openNew} /> : null}
        <search css={[cluster.tight, styles.toolbar]}>
          <TextField
            ref={searchRef}
            type="search"
            label={t({ en: "Search transactions", zh: "搜索交易" })}
            labelHidden
            placeholder={
              isWide
                ? t({
                    en: "Search payee, note or category",
                    zh: "搜索商家、备注或分类",
                  })
                : t({ en: "Search", zh: "搜索" })
            }
            leading={<MagnifyingGlassIcon weight="bold" />}
            aria-keyshortcuts="/"
            maxLength={MAX_QUERY_LENGTH}
            css={styles.search}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              url.setFilters({
                ...url.filters,
                query: event.target.value.trim(),
              });
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query !== "") {
                event.preventDefault();
                setQuery("");
                url.setFilters({ ...url.filters, query: "" });
              }
            }}
          />
          <TransactionFilterBar
            filters={filters}
            onChange={setFilters}
            reviewCount={counts.review}
            expectedCount={counts.expected}
            members={members}
            accounts={accounts}
            accountGroups={accountGroups}
            categories={categories}
            lookups={lookups}
            today={today}
          />
        </search>
      </div>

      {!bootstrapped ? (
        <div css={[stack.item, plainList.list]} aria-busy="true">
          {Array.from({ length: 8 }, (_, index) => (
            <div
              key={index}
              css={[flex.row, plainList.row, styles.skeletonRow]}
            >
              <Skeleton width="2.25rem" height="2.25rem" shape="round" />
              <div css={[stack.tight, styles.grow]}>
                <Skeleton width="60%" height="1rem" />
                <Skeleton width="35%" height="0.75rem" />
              </div>
            </div>
          ))}
        </div>
      ) : list.items.length === 0 ? (
        <EmptyState
          level={2}
          title={
            rows.length === 0
              ? t({
                  en: "No transactions yet. Type one above, such as 12.50 Tesco.",
                  zh: "还没有交易。在上方输入一笔，例如 12.50 Tesco。",
                })
              : t({
                  en: "Nothing matches these filters.",
                  zh: "没有符合筛选条件的交易。",
                })
          }
        />
      ) : (
        <TransactionList
          listRef={listRef}
          dataKey={JSON.stringify(deferredFilters)}
          items={list.items}
          lookups={lookups}
          entriesByTransaction={entriesByTransaction}
          amounts={amounts}
          tagIdsByTransaction={tagIdsByTransaction}
          pendingKeys={pendingKeys}
          baseCurrency={baseCurrency}
          locale={locale}
          today={today}
          selectedId={url.selectedId}
          reviewMode={filters.review}
          categoriesByKind={categoriesByKind}
          actions={rowActions}
          listLabel={listLabel}
        />
      )}
    </div>
  );

  return (
    <>
      <NavigationSplitView
        linkComponent={ColumnLink}
        linkStatus={null}
        replace={replace}
        css={pageColumn.report}
        content={{
          label: t({ en: "Transactions", zh: "交易" }),
          accessory: <FinanceAddButton />,
          node: master,
        }}
        detail={
          url.selectedId !== null
            ? {
                label: t({ en: "Transaction", zh: "交易" }),
                key: url.selectedId,
                closeLabel: t({ en: "Close", zh: "关闭" }),
                back: {
                  href: url.hrefWithout(),
                  label: t({ en: "Transactions", zh: "交易" }),
                },
                node: task.detail(url.selectedId),
              }
            : null
        }
      />
      {task.sheet}
      {instructionChange.sheet}
    </>
  );
}

const styles = stylex.create({
  toolbar: {
    alignItems: "center",
  },
  search: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "16rem",
  },
  skeletonRow: {
    gap: rhythm.item,
  },
  grow: {
    flexGrow: 1,
  },
});
