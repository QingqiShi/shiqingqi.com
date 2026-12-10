"use client";

import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { Button } from "@tuja/ui/components/button";
import type { LinkSlotProps } from "@tuja/ui/components/link-provider";
import { tabViewWidth } from "@tuja/ui/primitives/view-width.stylex";
import { ColumnLink } from "../navigation/column-link.tsx";
import { useNewTransactionHref } from "./use-new-transaction-href.ts";

export function NewTransactionLink(props: LinkSlotProps) {
  return <ColumnLink {...props} opens />;
}

/**
 * The floating Add action, shown where the tab bar shows. It opens a blank
 * expense (`?new=expense`) in a sheet over the current screen, and that
 * screen hosts the sheet through `useTransactionTask`. Where the rail shows,
 * `FinanceRailAdd` is the Add action instead. Each screen floats this button
 * over its content as the `accessory` of a `NavigationSplitView` column. In
 * the skeleton of a screen that is still opening, the sheet opens over that
 * screen.
 */
export function FinanceAddButton() {
  const href = useNewTransactionHref();

  return (
    <div css={styles.barOnly}>
      <Button
        href={href}
        linkComponent={NewTransactionLink}
        look="primary"
        size="lg"
        icon={<PlusIcon weight="bold" />}
        aria-keyshortcuts="n"
      >
        {t({ en: "Add", zh: "记一笔" })}
      </Button>
    </div>
  );
}

const styles = stylex.create({
  barOnly: {
    display: { default: "block", [tabViewWidth.fromRail]: "none" },
  },
});
