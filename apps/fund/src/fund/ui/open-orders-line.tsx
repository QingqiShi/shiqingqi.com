"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { TabViewLink } from "@tuja/ui/components/tab-view";

/** How many orders are open, with a link to the Desk, where the user records their fills. */
export function OpenOrdersLine({ count }: { count: number }) {
  const locale = useLocale();
  return (
    <List>
      {count === 0 ? (
        <ListRow
          wrap
          detail={t({
            en: "The orders the team places show on the Desk, where you record their fills.",
            zh: "团队下的订单会出现在交易台，你在那里记录成交。",
          })}
        >
          {t({ en: "No open orders", zh: "没有开着的订单" })}
        </ListRow>
      ) : (
        <ListRow
          wrap
          href={getLocalePath("/", locale)}
          linkComponent={TabViewLink}
          detail={t({
            en: "On the Desk, where you record their fills",
            zh: "在交易台上，你在那里记录成交",
          })}
        >
          {count === 1
            ? t({ en: "1 open order", zh: "1 笔开着的订单" })
            : t({ en: "{n} open orders", zh: "{n} 笔开着的订单" }).replace(
                "{n}",
                String(count),
              )}
        </ListRow>
      )}
    </List>
  );
}
