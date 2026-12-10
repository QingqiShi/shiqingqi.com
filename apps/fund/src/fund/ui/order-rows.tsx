"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import type { FillView } from "../views/load-portfolio.ts";
import type { OrderView } from "../views/order-view.ts";
import { displayDate } from "./display-date.ts";
import { EditButton } from "./edit-button.tsx";
import { formatMoney } from "./format-money.ts";
import { orderName } from "./order-name.ts";
import { OrderRow } from "./order-row.tsx";
import { SideBadge } from "./side-badge.tsx";

function FillRow({ fill }: { fill: FillView }) {
  const locale = useLocale();
  return (
    <ListRow
      wrap
      leading={<SideBadge side={fill.side} />}
      detail={t({
        en: "{date} · {name} · commission {fee}",
        zh: "{date} · {name} · 手续费 {fee}",
      })
        .replace("{date}", displayDate(fill.filledOn, locale, "dayYear"))
        .replace("{name}", fill.name)
        .replace("{fee}", formatMoney(fill.fee))}
      value={fill.priceText}
      actions={
        fill.edit === null ? undefined : (
          <EditButton edit={{ kind: "fill", fill: fill.edit }} />
        )
      }
    >
      {orderName(fill)}
    </ListRow>
  );
}

/** Orders that are open with the broker, or the fills of the past, as rows. */
export function OrderRows(
  props:
    | { kind: "open"; orders: readonly OrderView[] }
    | { kind: "fills"; fills: readonly FillView[] },
) {
  return (
    <List>
      {props.kind === "open"
        ? props.orders.map((order) => <OrderRow key={order.id} order={order} />)
        : props.fills.map((fill) => <FillRow key={fill.id} fill={fill} />)}
    </List>
  );
}
