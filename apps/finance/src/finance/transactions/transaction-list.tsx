"use client";

import * as stylex from "@stylexjs/stylex";
import { listSurface } from "@tuja/ui/components/list.stylex";
import { useSplitViewColumn } from "@tuja/ui/components/navigation-split-view";
import { plainList } from "@tuja/ui/primitives/layout.stylex";
import { space } from "@tuja/ui/tokens.stylex";
import type { Ref } from "react";
import {
  List,
  useDynamicRowHeight,
  type ListImperativeAPI,
  type RowComponentProps,
} from "react-window";
import type { CategoryRow, EntryRow } from "../sync/row-schemas.ts";
import type { TransactionListItem } from "./build-transaction-list.ts";
import { DayHeader } from "./day-header.tsx";
import { DayTotals } from "./day-totals.tsx";
import type { TransactionLookups } from "./select-transaction-lookups.ts";
import {
  TransactionListRow,
  type TransactionRowActions,
} from "./transaction-list-row.tsx";

interface RowProps {
  items: readonly TransactionListItem[];
  lookups: TransactionLookups;
  entriesByTransaction: ReadonlyMap<string, readonly EntryRow[]>;
  /** From `selectTransactionAmounts`. */
  amounts: ReadonlyMap<string, number>;
  tagIdsByTransaction: ReadonlyMap<string, readonly string[]>;
  pendingKeys: ReadonlySet<string>;
  baseCurrency: string;
  locale: string;
  today: string;
  selectedId: string | null;
  reviewMode: boolean;
  categoriesByKind: {
    expense: readonly CategoryRow[];
    income: readonly CategoryRow[];
  };
  actions: TransactionRowActions;
}

interface TransactionListProps extends RowProps {
  listLabel: string;
  listRef?: Ref<ListImperativeAPI>;
  /** Changes when the list shows a different set of Transactions. */
  dataKey: string;
}

const NO_ENTRIES: readonly EntryRow[] = [];
const NO_TAGS: readonly string[] = [];
const DEFAULT_ROW_HEIGHT = 79.78125;

function rowKey(index: number, { items }: RowProps) {
  const item = items[index];
  return item.type === "day" ? `day:${item.day}` : item.row.id;
}

function Row({
  ariaAttributes,
  style,
  index,
  items,
  lookups,
  entriesByTransaction,
  amounts,
  tagIdsByTransaction,
  pendingKeys,
  baseCurrency,
  locale,
  today,
  selectedId,
  reviewMode,
  categoriesByKind,
  actions,
}: RowComponentProps<RowProps>) {
  const item = items[index];
  return (
    <div {...ariaAttributes} style={style}>
      {item.type === "day" ? (
        <DayHeader day={item.day} today={today} locale={locale}>
          <DayTotals
            expenseMinor={item.expenseMinor}
            incomeMinor={item.incomeMinor}
            currency={baseCurrency}
            locale={locale}
          />
        </DayHeader>
      ) : (
        <TransactionListRow
          row={item.row}
          entries={entriesByTransaction.get(item.row.id) ?? NO_ENTRIES}
          countedMinor={amounts.get(item.row.id) ?? 0}
          tagIds={tagIdsByTransaction.get(item.row.id) ?? NO_TAGS}
          lookups={lookups}
          baseCurrency={baseCurrency}
          locale={locale}
          today={today}
          isSelected={item.row.id === selectedId}
          isPending={pendingKeys.has(`transactions:${item.row.id}`)}
          reviewMode={reviewMode}
          categoriesOfKind={
            item.row.kind === "income"
              ? categoriesByKind.income
              : categoriesByKind.expense
          }
          actions={actions}
        />
      )}
    </div>
  );
}

/**
 * The day-grouped list: a header per day with its spending and income, then
 * the day's Transactions. Only the visible rows are in the DOM, so the list
 * stays fast with tens of thousands of rows.
 */
export function TransactionList({
  listLabel,
  listRef,
  dataKey,
  ...rowProps
}: TransactionListProps) {
  const scrollParent = useSplitViewColumn()?.scroller;
  const rowHeight = useDynamicRowHeight({
    defaultRowHeight: DEFAULT_ROW_HEIGHT,
    key: dataKey,
  });
  if (scrollParent === null) return null;
  return (
    <div css={[plainList.list, listSurface.plain, styles.list]}>
      <List
        key={scrollParent ? "master" : "window"}
        listRef={listRef}
        aria-label={listLabel}
        scrollElement={scrollParent ?? "window"}
        rowComponent={Row}
        rowCount={rowProps.items.length}
        rowHeight={rowHeight}
        rowKey={rowKey}
        rowProps={rowProps}
        overscanCount={10}
      />
    </div>
  );
}

const styles = stylex.create({
  // The first row has up to `space._3` of padding above its text. The list
  // moves up by that amount, so that the first line of text sits one gap
  // below the block above the list.
  list: {
    containerType: "inline-size",
    marginBlockStart: `calc(-1 * ${space._3})`,
  },
});
