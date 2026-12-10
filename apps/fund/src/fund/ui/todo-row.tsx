"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import type { Ref } from "react";
import { formatPrice, formatShares } from "../orders/format-price.ts";
import type {
  CancelledOrderView,
  DeskView,
  TicketView,
} from "../views/load-desk.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { orderName } from "./order-name.ts";
import { SideBadge } from "./side-badge.tsx";
import { isUnusualSplit } from "./split-form.tsx";
import type { TodoItem } from "./todo-items.ts";

interface RowTarget {
  onPick: () => void;
  ref: Ref<HTMLElement>;
}

function TicketRow({
  order,
  today,
  onPick,
  ref,
}: RowTarget & { order: TicketView; today: string }) {
  const locale = useLocale();
  const life = (
    order.expired
      ? t({ en: "Ended {date}", zh: "{date} 到期" })
      : order.validUntil === today
        ? t({ en: "Today only", zh: "只今天有效" })
        : t({ en: "Good through {date}", zh: "有效至 {date}" })
  ).replace("{date}", displayDate(order.validUntil, locale, "weekday"));
  const filled = t({
    en: "{filled} of {quantity} filled",
    zh: "已成交 {filled}/{quantity} 股",
  })
    .replace("{filled}", formatShares(order.filled))
    .replace("{quantity}", formatShares(order.quantity));
  return (
    <ListRow
      ref={ref}
      wrap
      leading={<SideBadge side={order.side} />}
      detail={order.filled === 0 ? life : `${life} · ${filled}`}
      value={order.limitText}
      onClick={onPick}
    >
      {orderName(order)}
    </ListRow>
  );
}

function CancelledRow({
  order,
  onPick,
  ref,
}: RowTarget & { order: CancelledOrderView }) {
  return (
    <ListRow
      ref={ref}
      wrap
      leading={
        <Badge intent="destructive">{t({ en: "Cancel", zh: "撤单" })}</Badge>
      }
      detail={t({
        en: "Cancel it at your broker if you placed it",
        zh: "如果已在券商下单，去撤掉",
      })}
      value={order.limitText}
      onClick={onPick}
    >
      <span css={cluster.tight}>
        {orderName(order)}
        <SideBadge side={order.side} />
      </span>
    </ListRow>
  );
}

function WaitingRow({
  order,
  onPick,
  ref,
}: RowTarget & { order: DeskView["waiting"][number] }) {
  const locale = useLocale();
  return (
    <ListRow
      ref={ref}
      wrap
      leading={<SideBadge side={order.side} />}
      detail={t({
        en: "Waiting for the risk officer · {from} to {to}",
        zh: "等风控签字 · {from} 至 {to}",
      })
        .replace("{from}", displayDate(order.placedFor, locale, "day"))
        .replace("{to}", displayDate(order.validUntil, locale, "day"))}
      value={formatPrice(order.limitPrice)}
      onClick={onPick}
    >
      {orderName(order)}
    </ListRow>
  );
}

function SplitRow({
  split,
  onPick,
  ref,
}: RowTarget & { split: DeskView["splits"][number] }) {
  const locale = useLocale();
  return (
    <ListRow
      ref={ref}
      wrap
      leading={
        <Badge intent="warning">
          {split.numerator < split.denominator
            ? t({ en: "Reverse split", zh: "合股" })
            : t({ en: "Split", zh: "拆股" })}
        </Badge>
      }
      detail={t({
        en: "{name} · {date} · {numerator} for {denominator}",
        zh: "{name} · {date} · {denominator} 换 {numerator}",
      })
        .replace("{date}", displayDate(split.date, locale, "weekday"))
        .replace("{numerator}", formatShares(split.numerator))
        .replace("{denominator}", formatShares(split.denominator))
        .replace("{name}", () => split.name)}
      extra={
        isUnusualSplit(split) ? (
          <Text as="span" look="caption" tone="warning">
            {t({
              en: "Likely a spin-off. If it is, the value of this position is wrong until you answer",
              zh: "可能是分拆上市：那样的话，在你回答之前这笔持仓的市值不准",
            })}
          </Text>
        ) : (
          <Text as="span" look="caption" tone="muted">
            {t({
              en: "Confirm what your broker shows",
              zh: "按券商显示确认",
            })}
          </Text>
        )
      }
      onClick={onPick}
    >
      {split.symbol}
    </ListRow>
  );
}

function DividendRow({
  dividend,
  onPick,
  ref,
}: RowTarget & { dividend: DeskView["dividends"][number] }) {
  const locale = useLocale();
  return (
    <ListRow
      ref={ref}
      wrap
      leading={
        <Badge intent="success">{t({ en: "Dividend", zh: "股息" })}</Badge>
      }
      detail={t({
        en: "{name} · ex-date {date}",
        zh: "{name} · 除息日 {date}",
      })
        .replace("{date}", displayDate(dividend.exDate, locale, "weekday"))
        .replace("{name}", () => dividend.name)}
      extra={
        <Text as="span" look="caption" tone="muted">
          {t({
            en: "Record it once your broker shows it",
            zh: "券商显示到账后录入",
          })}
        </Text>
      }
      value={formatMoney(dividend.net)}
      onClick={onPick}
    >
      {dividend.symbol}
    </ListRow>
  );
}

/** One row of the Desk's list, which shows what the user must not miss about the item without a tap. */
export function TodoRow({
  item,
  today,
  ...target
}: RowTarget & { item: TodoItem; today: string }) {
  switch (item.kind) {
    case "ticket":
      return <TicketRow order={item.order} today={today} {...target} />;
    case "cancelled":
      return <CancelledRow order={item.order} {...target} />;
    case "waiting":
      return <WaitingRow order={item.order} {...target} />;
    case "dividend":
      return <DividendRow dividend={item.dividend} {...target} />;
    case "split":
      return <SplitRow split={item.split} {...target} />;
  }
}
