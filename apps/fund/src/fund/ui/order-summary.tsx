"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { CardDescription } from "@tuja/ui/components/card-description";
import { CardHeader } from "@tuja/ui/components/card-header";
import { CardTitle } from "@tuja/ui/components/card-title";
import { Divider } from "@tuja/ui/components/divider";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { Text } from "@tuja/ui/components/text";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import type { ReactNode } from "react";
import { commission } from "../ledger/commission.ts";
import { formatPrice } from "../orders/format-price.ts";
import type { OrderOutlook } from "../views/order-view.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { FundSplitBar } from "./fund-split-bar.tsx";
import { SideBadge } from "./side-badge.tsx";

function LastCloseStat({
  limitPrice,
  last,
}: {
  limitPrice: number;
  last: NonNullable<OrderOutlook["last"]>;
}) {
  const locale = useLocale();
  const gap = (limitPrice / last.price - 1) * 100;
  const distance =
    Math.abs(gap) < 0.05
      ? t({ en: "limit at the close", zh: "限价与收盘价持平" })
      : (gap < 0
          ? t({ en: "limit {pct} lower", zh: "限价低 {pct}" })
          : t({ en: "limit {pct} higher", zh: "限价高 {pct}" })
        ).replace("{pct}", formatPercent(Math.abs(gap)));
  return (
    <Stat
      label={t({ en: "Last close", zh: "最近收盘价" })}
      value={formatPrice(last.price)}
      detail={`${displayDate(last.date, locale)} · ${distance}`}
    />
  );
}

interface OrderSummaryProps {
  order: {
    side: "buy" | "sell";
    symbol: string;
    name: string;
    quantity: number;
    limitPrice: number;
    placedFor: string;
    validUntil: string;
    filled: number;
    /** What the fills were worth and their commission, for an order that has filled. */
    fillsValue?: number;
    fillsFee?: number;
  };
  /** Absent for an order that can no longer fill. */
  outlook?: OrderOutlook;
  /** A badge beside the side. */
  status?: ReactNode;
  /** When the order can still fill, shows when it lapses; otherwise shows the days it was valid for. */
  ends: boolean;
}

/**
 * An order as figures: its limit beside the last close; its shares and what
 * they cost or bring, with the commission; and, when `outlook` is given, the
 * fund after the fill.
 */
export function OrderFigures({
  order,
  outlook,
  ends,
}: Omit<OrderSummaryProps, "status">) {
  const locale = useLocale();
  const { side, symbol, quantity, limitPrice, filled } = order;
  const isBuy = side === "buy";
  const open = quantity - filled;
  const done = open === 0 && order.fillsValue !== undefined;
  const fee = done
    ? (order.fillsFee ?? 0)
    : commission(open > 0 ? open : quantity, limitPrice);
  const value = done
    ? (order.fillsValue ?? 0)
    : (open > 0 ? open : quantity) * limitPrice;
  const isPart = filled > 0 && open > 0;
  const buyLabel = done
    ? t({ en: "Paid", zh: "实际投入" })
    : isPart
      ? t({ en: "Cost of the rest", zh: "剩余部分投入" })
      : ends
        ? t({ en: "Total cost", zh: "总投入" })
        : t({ en: "Planned cost", zh: "计划投入" });
  const sellLabel = done
    ? t({ en: "Received", zh: "实际到账" })
    : isPart
      ? t({ en: "Proceeds of the rest", zh: "剩余部分到账" })
      : ends
        ? t({ en: "Total proceeds", zh: "总到账" })
        : t({ en: "Planned proceeds", zh: "计划到账" });
  const totalLabel = isBuy ? buyLabel : sellLabel;
  const shares = (count: number) => count.toLocaleString("en-GB");
  const last = outlook?.last ?? null;
  const after = outlook?.after ?? null;
  return (
    <div css={stack.item}>
      <StatGroup look="plain">
        <Stat
          label={
            isBuy
              ? t({ en: "Buy limit", zh: "限价买入" })
              : t({ en: "Sell limit", zh: "限价卖出" })
          }
          value={formatPrice(limitPrice)}
          detail={
            isBuy
              ? t({ en: "At this price or lower", zh: "这个价或更低才买" })
              : t({ en: "At this price or higher", zh: "这个价或更高才卖" })
          }
        />
        {last === null ? null : (
          <LastCloseStat limitPrice={limitPrice} last={last} />
        )}
        <Stat
          label={t({ en: "Shares", zh: "股数" })}
          value={(quantity === 1
            ? t({ en: "{n} share", zh: "{n} 股" })
            : t({ en: "{n} shares", zh: "{n} 股" })
          ).replace("{n}", shares(quantity))}
          detail={
            filled === 0
              ? undefined
              : t({ en: "{n} filled", zh: "已成交 {n} 股" }).replace(
                  "{n}",
                  shares(filled),
                )
          }
        />
        <Stat
          label={totalLabel}
          value={formatMoney(isBuy ? value + fee : value - fee)}
          detail={(isBuy
            ? t({
                en: "{fee} commission included",
                zh: "含手续费 {fee}",
              })
            : t({ en: "After {fee} commission", zh: "已扣手续费 {fee}" })
          ).replace("{fee}", formatMoney(fee))}
        />
      </StatGroup>
      {after === null ? null : (
        <>
          <Divider />
          <FundSplitBar symbol={symbol} after={after} />
        </>
      )}
      {ends ? (
        <Text as="p" look="bodySmall" measure="none">
          {t({
            en: "Good through {date}. What has not filled by then lapses.",
            zh: "{date}之后，没成交的部分自动失效。",
          }).replace(
            "{date}",
            displayDate(order.validUntil, locale, "weekday"),
          )}
        </Text>
      ) : (
        <Text as="p" look="bodySmall" tone="muted" measure="none">
          {order.placedFor === order.validUntil
            ? t({ en: "For {date} only", zh: "只在{date}有效" }).replace(
                "{date}",
                displayDate(order.validUntil, locale, "weekday"),
              )
            : t({
                en: "Good from {from} through {to}",
                zh: "有效期：{from}至{to}",
              })
                .replace(
                  "{from}",
                  displayDate(order.placedFor, locale, "weekday"),
                )
                .replace(
                  "{to}",
                  displayDate(order.validUntil, locale, "weekday"),
                )}
        </Text>
      )}
    </div>
  );
}

/** An order as a card of figures: its stock and side over `OrderFigures`. */
export function OrderSummary({ status, ...figures }: OrderSummaryProps) {
  const { side, symbol, name } = figures.order;
  return (
    <div css={stack.item}>
      <CardHeader
        action={
          <span css={cluster.tight}>
            {status}
            <SideBadge side={side} />
          </span>
        }
      >
        <CardTitle level={3}>{symbol}</CardTitle>
        <CardDescription>{name}</CardDescription>
      </CardHeader>
      <OrderFigures {...figures} />
    </div>
  );
}
