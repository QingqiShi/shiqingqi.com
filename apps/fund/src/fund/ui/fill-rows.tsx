"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import type { FillView } from "../views/load-portfolio.ts";
import { EditButton } from "./edit-button.tsx";
import { formatMoney } from "./format-money.ts";
import { orderName } from "./order-name.ts";
import { SideBadge } from "./side-badge.tsx";
import { useDisplayDate } from "./today.tsx";

function FillRow({ fill }: { fill: FillView }) {
  const displayDate = useDisplayDate();
  return (
    <ListRow
      wrap
      leading={<SideBadge side={fill.side} />}
      detail={t({
        en: "{date} · {name} · commission {fee}",
        zh: "{date} · {name} · 手续费 {fee}",
      })
        .replace("{date}", displayDate(fill.filledOn))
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

/** The fills the user recorded, each with its commission and a way to change it. */
export function FillRows({ fills }: { fills: readonly FillView[] }) {
  return (
    <List>
      {fills.map((fill) => (
        <FillRow key={fill.id} fill={fill} />
      ))}
    </List>
  );
}
