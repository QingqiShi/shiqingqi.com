"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { ListRow } from "@tuja/ui/components/list-row";
import { Text } from "@tuja/ui/components/text";
import type { Ref } from "react";
import { formatPrice, formatShares } from "../orders/format-price.ts";
import type {
  CancelledOrderView,
  TicketView,
  TodoView,
} from "../views/load-desk.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { isUnusualSplit } from "./split-form.tsx";
import type { TodoItem } from "./todo-items.ts";
import { useOrderWords } from "./use-order-words.ts";

interface RowTarget {
  onPick: () => void;
  ref: Ref<HTMLElement>;
}

function LimitSide({ side }: { side: "buy" | "sell" }) {
  return side === "buy"
    ? t({ en: "at most", zh: "最高价" })
    : t({ en: "at least", zh: "最低价" });
}

function Name({ children }: { children: string }) {
  return (
    <Text as="span" look="body" weight="semibold">
      {children}
    </Text>
  );
}

function TicketRow({
  order,
  today,
  onPick,
  ref,
}: RowTarget & { order: TicketView; today: string }) {
  const locale = useLocale();
  const words = useOrderWords();
  const life = (
    order.expired
      ? t({ en: "Ended {date}", zh: "{date}到期" })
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
      detail={order.filled === 0 ? life : `${life} · ${filled}`}
      value={<Name>{order.limitText}</Name>}
      valueDetail={<LimitSide side={order.side} />}
      onClick={onPick}
    >
      <Name>{words(order)}</Name>
    </ListRow>
  );
}

function CancelledRow({
  order,
  onPick,
  ref,
}: RowTarget & { order: CancelledOrderView }) {
  const words = useOrderWords();
  return (
    <ListRow
      ref={ref}
      wrap
      detail={t({
        en: "Cancel it at your broker if you placed it",
        zh: "如果已在券商下单，去撤掉",
      })}
      value={<Name>{order.limitText}</Name>}
      onClick={onPick}
    >
      <Name>
        {t({ en: "Cancel: {order}", zh: "撤单：{order}" }).replace(
          "{order}",
          words(order),
        )}
      </Name>
    </ListRow>
  );
}

function WaitingRow({
  order,
  onPick,
  ref,
}: RowTarget & { order: TodoView["waiting"][number] }) {
  const locale = useLocale();
  const words = useOrderWords();
  return (
    <ListRow
      ref={ref}
      wrap
      detail={t({
        en: "Will not open · {from} to {to}",
        zh: "不会生效 · {from}至 {to}",
      })
        .replace("{from}", displayDate(order.placedFor, locale, "day"))
        .replace("{to}", displayDate(order.validUntil, locale, "day"))}
      value={<Name>{formatPrice(order.limitPrice)}</Name>}
      onClick={onPick}
    >
      <Name>{words(order)}</Name>
    </ListRow>
  );
}

function SplitRow({
  split,
  onPick,
  ref,
}: RowTarget & { split: TodoView["splits"][number] }) {
  const locale = useLocale();
  return (
    <ListRow
      ref={ref}
      wrap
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
      <Name>
        {(split.numerator < split.denominator
          ? t({ en: "{symbol} reverse split", zh: "{symbol} 合股" })
          : t({ en: "{symbol} split", zh: "{symbol} 拆股" })
        ).replace("{symbol}", split.symbol)}
      </Name>
    </ListRow>
  );
}

function DividendRow({
  dividend,
  onPick,
  ref,
}: RowTarget & { dividend: TodoView["dividends"][number] }) {
  const locale = useLocale();
  return (
    <ListRow
      ref={ref}
      wrap
      detail={(dividend.payDate === undefined
        ? t({
            en: "{name} · ex-date {date}",
            zh: "{name} · 除息日 {date}",
          })
        : t({
            en: "{name} · pay date {date}",
            zh: "{name} · 支付日 {date}",
          })
      )
        .replace(
          "{date}",
          displayDate(dividend.payDate ?? dividend.exDate, locale, "weekday"),
        )
        .replace("{name}", () => dividend.name)}
      extra={
        <Text as="span" look="caption" tone="muted">
          {t({
            en: "Record it once your broker shows it",
            zh: "券商显示到账后录入",
          })}
        </Text>
      }
      value={<Name>{formatMoney(dividend.net)}</Name>}
      onClick={onPick}
    >
      <Name>
        {t({ en: "{symbol} dividend", zh: "{symbol} 股息" }).replace(
          "{symbol}",
          dividend.symbol,
        )}
      </Name>
    </ListRow>
  );
}

/** One row of the to-do list, which shows what the user must not miss about the item without a tap. */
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
