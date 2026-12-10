"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Heading } from "@tuja/ui/components/heading";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import { animate } from "@tuja/ui/primitives/motion.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm } from "@tuja/ui/tokens.stylex";
import type { AnalyticsIndex } from "../analytics/types.ts";
import { displayDay } from "../domain/dates/display-day.ts";
import { fromEpochDay } from "../domain/dates/to-epoch-day.ts";
import { formatMoney } from "../domain/money/format-money.ts";
import { financeHref } from "../navigation/finance-href.ts";
import { useReplica } from "../replica/use-replica.ts";
import { selectEntriesByTransaction } from "../store/select-entries-by-transaction.ts";
import { selectTagIdsByTransaction } from "../store/select-tag-ids-by-transaction.ts";
import { useDescribeTransaction } from "../transactions/use-describe-transaction.ts";
import { useTransactionLookups } from "../transactions/use-transaction-lookups.ts";
import { largestFirst, type MonthDay } from "./build-month-view.ts";

interface MonthDayDetailProps {
  day: MonthDay | null;
  index: AnalyticsIndex;
  currency: string;
}

const NO_ENTRIES: never[] = [];

/** The most Transactions a day lists here. Activity has the rest. */
const MAX_ROWS = 6;

/**
 * The largest Transactions of the picked day, each a link to that
 * Transaction. When the day has more Transactions, a link opens the whole
 * day in Activity. When no day is picked, it shows a hint.
 */
export function MonthDayDetail({ day, index, currency }: MonthDayDetailProps) {
  const locale = useLocale();
  const transactions = useReplica((snapshot) => snapshot.tables.transactions);
  const entriesByTransaction = useReplica(selectEntriesByTransaction);
  const tagIdsByTransaction = useReplica(selectTagIdsByTransaction);
  const lookups = useTransactionLookups();
  const describe = useDescribeTransaction(lookups);
  const nothing = t({
    en: "Nothing recorded on this day.",
    zh: "这一天没有记录。",
  });
  const hint = t({
    en: "Pick a day to see what came in and went out.",
    zh: "选择一天，查看当天的收支。",
  });

  if (day === null) {
    return (
      <Text look="bodySmall" tone="muted" measure="none">
        {hint}
      </Text>
    );
  }

  const shownRows = day.rows.toSorted(largestFirst(index)).slice(0, MAX_ROWS);
  const hiddenCount = day.rows.length - shownRows.length;
  const dayKey = fromEpochDay(day.epochDay);
  const spent = day.rows.reduce(
    (sum, row) => (index.kinds[row] === 0 ? sum - index.amounts[row] : sum),
    0,
  );

  return (
    <div key={day.epochDay} css={[stack.tight, animate.fadeIn]}>
      <div css={styles.header}>
        <Heading level={3} look="h4">
          {displayDay(day.epochDay, locale, "weekday")}
        </Heading>
        {spent === 0 ? null : (
          <Text as="span" look="caption" tone="muted" numeric>
            {formatMoney(-Math.round(spent), currency, locale, {
              signDisplay: "exceptZero",
            })}
          </Text>
        )}
      </div>
      {day.rows.length === 0 ? (
        <Text look="bodySmall" tone="muted" measure="none">
          {nothing}
        </Text>
      ) : (
        <List form="plain">
          {shownRows.map((row) => {
            const id = index.transactionIds[row];
            const transaction = transactions.get(id);
            if (!transaction) return null;
            const description = describe(transaction, {
              entries: entriesByTransaction.get(id) ?? NO_ENTRIES,
              tagIds: tagIdsByTransaction.get(id) ?? NO_ENTRIES,
              accountId: null,
            });
            return (
              <ListRow
                key={id}
                href={financeHref({ screen: "transactions", id }, locale)}
                linkComponent={TabViewLink}
                caret={false}
                leading={description.icon}
                leadingShape="circle"
                detail={description.subtitle}
                value={formatMoney(
                  Math.round(index.amounts[row]),
                  currency,
                  locale,
                  { signDisplay: "exceptZero" },
                )}
              >
                {description.title}
              </ListRow>
            );
          })}
          {hiddenCount > 0 ? (
            <ListRow
              href={financeHref(
                {
                  screen: "transactions",
                  filters: { from: dayKey, to: dayKey },
                },
                locale,
              )}
              linkComponent={TabViewLink}
              trailing={
                <Text as="span" look="bodySmall" tone="muted" numeric>
                  {`+${hiddenCount.toLocaleString(locale)}`}
                </Text>
              }
            >
              {t({
                en: "See all in Activity",
                zh: "在交易中查看全部",
              })}
            </ListRow>
          ) : null}
        </List>
      )}
    </div>
  );
}

const styles = stylex.create({
  header: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: rhythm.item,
  },
});
