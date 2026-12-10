import { ArrowsLeftRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowsLeftRight";
import * as stylex from "@stylexjs/stylex";
import { Text } from "@tuja/ui/components/text";
import type { ReactNode } from "react";
import type { TransactionRow } from "../sync/row-schemas.ts";
import type { TransactionLookups } from "./select-transaction-lookups.ts";

/**
 * The icon of a Transaction in a list, hidden from screen readers: arrows for
 * a transfer, otherwise the Category's emoji, otherwise the first letter of
 * the title.
 */
export function transactionIcon(
  transaction: Pick<TransactionRow, "kind" | "categoryId">,
  lookups: Pick<TransactionLookups, "categoryEmojiById">,
  title: string,
): ReactNode {
  return (
    <span aria-hidden css={styles.icon}>
      {iconOf(transaction, lookups, title)}
    </span>
  );
}

function iconOf(
  transaction: Pick<TransactionRow, "kind" | "categoryId">,
  lookups: Pick<TransactionLookups, "categoryEmojiById">,
  title: string,
): ReactNode {
  if (transaction.kind === "transfer") {
    return <ArrowsLeftRightIcon weight="bold" />;
  }
  const emoji =
    transaction.categoryId === null
      ? undefined
      : lookups.categoryEmojiById.get(transaction.categoryId);
  if (emoji !== undefined && emoji !== "") return emoji;
  return (
    <Text as="span" look="label" tone="muted">
      {(title || "·").trim().slice(0, 1).toUpperCase()}
    </Text>
  );
}

const styles = stylex.create({
  icon: {
    display: "flex",
  },
});
