"use client";

import { ArrowsSplitIcon } from "@phosphor-icons/react/dist/ssr/ArrowsSplit";
import { GitForkIcon } from "@phosphor-icons/react/dist/ssr/GitFork";
import { LockSimpleIcon } from "@phosphor-icons/react/dist/ssr/LockSimple";
import { LockSimpleOpenIcon } from "@phosphor-icons/react/dist/ssr/LockSimpleOpen";
import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Table } from "@tuja/ui/components/table";
import { TableBody } from "@tuja/ui/components/table-body";
import { TableCell } from "@tuja/ui/components/table-cell";
import { TableHead } from "@tuja/ui/components/table-head";
import { TableHeaderCell } from "@tuja/ui/components/table-header-cell";
import { TableRow } from "@tuja/ui/components/table-row";
import { Text } from "@tuja/ui/components/text";
import { align } from "@tuja/ui/primitives/flex.stylex";
import { show } from "@tuja/ui/primitives/show.stylex";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { formatPrice } from "../orders/format-price.ts";
import { TRADING_TERMS } from "../trading-terms.ts";
import type { LotView, PositionView } from "../views/load-portfolio.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { useLiveValuation } from "./live-prices.tsx";
import { orderName } from "./order-name.ts";
import { SellableBadge } from "./sellable-badge.tsx";
import { SignedMoney } from "./signed-money.tsx";

/** Marks a position whose split is unconfirmed, so the shares shown are the shares before the split. */
function UnconfirmedSplitBadge({
  kind,
}: {
  kind: PositionView["unconfirmedSplit"];
}) {
  if (kind === null) return null;
  return (
    <Badge size="sm" intent="warning" icon={<ArrowsSplitIcon weight="bold" />}>
      {kind === "reverse"
        ? t({
            en: "Unconfirmed reverse split",
            zh: "合股待确认",
          })
        : t({ en: "Unconfirmed split", zh: "拆股待确认" })}
    </Badge>
  );
}

/** Marks shares that came from a spin-off. */
function SpinOffBadges({ position }: { position: PositionView }) {
  const locale = useLocale();
  return (
    <>
      {position.fromSpinOff === null ? null : (
        <Badge size="sm" intent="info" icon={<GitForkIcon weight="bold" />}>
          {t({
            en: "Spin-off of {parent}, {date}",
            zh: "{parent} 分拆所得，{date}",
          })
            .replace("{parent}", position.fromSpinOff.parent)
            .replace(
              "{date}",
              displayDate(position.fromSpinOff.date, locale, "dayYear"),
            )}
        </Badge>
      )}
    </>
  );
}

function PositionRow({ position }: { position: PositionView }) {
  const facts = t({
    en: "{n} shares · {weight} · avg {cost} · last {last}",
    zh: "{n} 股 · {weight} · 均价 {cost} · 现价 {last}",
  })
    .replace("{n}", position.quantity.toLocaleString("en-GB"))
    .replace("{weight}", formatPercent(position.weightPct))
    .replace("{cost}", position.averageCostText)
    .replace("{last}", position.lastText);
  return (
    <ListRow
      wrap
      detail={position.name}
      value={formatMoney(position.value)}
      valueDetail={
        <SignedMoney
          amount={position.pnl}
          pct={position.pnlPct}
          look="caption"
        />
      }
      extra={
        <>
          <Text as="span" look="caption" tone="muted" numeric>
            {facts}
          </Text>
          <span css={cluster.tight}>
            <SellableBadge {...position} />
            <UnconfirmedSplitBadge kind={position.unconfirmedSplit} />
            <SpinOffBadges position={position} />
          </span>
        </>
      }
    >
      {position.symbol}
    </ListRow>
  );
}

function PositionTableRow({ position }: { position: PositionView }) {
  return (
    <TableRow>
      <TableHeaderCell scope="row">
        <span css={stack.text}>
          <Text as="span" look="bodySmall" weight="semibold">
            {position.symbol}
          </Text>
          <Text as="span" look="caption" tone="muted">
            {position.name}
          </Text>
        </span>
      </TableHeaderCell>
      <TableCell numeric>{position.quantity.toLocaleString("en-GB")}</TableCell>
      <TableCell numeric>{position.averageCostText}</TableCell>
      <TableCell numeric>{position.lastText}</TableCell>
      <TableCell numeric>{formatMoney(position.value)}</TableCell>
      <TableCell numeric>{formatPercent(position.weightPct)}</TableCell>
      <TableCell numeric>
        <SignedMoney amount={position.pnl} pct={position.pnlPct} />
      </TableCell>
      <TableCell>
        <span css={[stack.tight, align.start]}>
          <SellableBadge {...position} />
          <UnconfirmedSplitBadge kind={position.unconfirmedSplit} />
          <SpinOffBadges position={position} />
        </span>
      </TableCell>
    </TableRow>
  );
}

/** The positions, valued at the closes until `LivePrices` has the latest prices, then at those: a table when the view is wide, a list of rows when it is narrow. */
export function PositionsView({
  positions: atCloses,
}: {
  positions: readonly PositionView[];
}) {
  const caption = t({ en: "Positions", zh: "持仓" });
  const live = useLiveValuation();
  const positions = atCloses.map((position) => {
    const latest = live?.positions.find(
      (row) => row.symbol === position.symbol,
    );
    return latest === undefined
      ? position
      : {
          ...position,
          lastText:
            latest.price === null
              ? position.lastText
              : formatPrice(latest.price),
          value: latest.value,
          weightPct: latest.weightPct,
          pnl: latest.pnl,
          pnlPct: latest.pnlPct,
        };
  });
  return (
    <>
      <div css={show.wide}>
        <Table caption={caption}>
          <TableHead>
            <TableRow>
              <TableHeaderCell scope="col">
                {t({ en: "Stock", zh: "股票" })}
              </TableHeaderCell>
              <TableHeaderCell scope="col" numeric>
                {t({ en: "Shares", zh: "股数" })}
              </TableHeaderCell>
              <TableHeaderCell scope="col" numeric>
                {t({ en: "Avg cost", zh: "均价" })}
              </TableHeaderCell>
              <TableHeaderCell scope="col" numeric>
                {t({ en: "Last", zh: "现价" })}
              </TableHeaderCell>
              <TableHeaderCell scope="col" numeric>
                {t({ en: "Value", zh: "市值" })}
              </TableHeaderCell>
              <TableHeaderCell scope="col" numeric>
                {t({ en: "Weight", zh: "权重" })}
              </TableHeaderCell>
              <TableHeaderCell scope="col" numeric>
                {t({ en: "Profit/loss", zh: "盈亏" })}
              </TableHeaderCell>
              <TableHeaderCell scope="col">
                {t({
                  en: "{n}-day minimum holding period",
                  zh: "{n} 天持有期",
                }).replace("{n}", String(TRADING_TERMS.minHoldDays))}
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {positions.map((position) => (
              <PositionTableRow key={position.symbol} position={position} />
            ))}
          </TableBody>
        </Table>
      </div>
      <div css={show.narrow}>
        <List aria-label={caption}>
          {positions.map((position) => (
            <PositionRow key={position.symbol} position={position} />
          ))}
        </List>
      </div>
    </>
  );
}

function LotRow({ lot }: { lot: LotView }) {
  const locale = useLocale();
  return (
    <ListRow
      wrap
      detail={(lot.spinOffParent === null
        ? lot.heldAtStart
          ? t({
              en: "Bought {date} · {cost} a share at the fund's start",
              zh: "{date} 买入 · 基金起步时每股成本 {cost}",
            })
          : t({
              en: "Bought {date} · {cost} a share",
              zh: "{date} 买入 · 每股成本 {cost}",
            })
        : (lot.heldAtStart
            ? t({
                en: "Spin-off of {parent} bought {date} · {cost} a share at the fund's start",
                zh: "{date} 买入的 {parent} 分拆所得 · 基金起步时每股成本 {cost}",
              })
            : t({
                en: "Spin-off of {parent} bought {date} · {cost} a share",
                zh: "{date} 买入的 {parent} 分拆所得 · 每股成本 {cost}",
              })
          ).replace("{parent}", lot.spinOffParent)
      )
        .replace("{date}", displayDate(lot.openedOn, locale, "dayYear"))
        .replace("{cost}", lot.costText)}
      trailing={
        lot.sellable ? (
          <Badge
            size="sm"
            intent="success"
            icon={<LockSimpleOpenIcon weight="bold" />}
          >
            {t({ en: "Can be sold", zh: "可卖出" })}
          </Badge>
        ) : (
          <Badge
            size="sm"
            intent="neutral"
            icon={<LockSimpleIcon weight="bold" />}
          >
            {t({ en: "Sellable from {date}", zh: "{date} 起可卖" }).replace(
              "{date}",
              displayDate(lot.sellableOn, locale, "dayYear"),
            )}
          </Badge>
        )
      }
    >
      {orderName(lot)}
    </ListRow>
  );
}

/** Each lot the fund holds, with the first date it may be sold. */
export function LotList({ lots }: { lots: readonly LotView[] }) {
  return (
    <List aria-label={t({ en: "Lots", zh: "批次" })}>
      {lots.map((lot) => (
        <LotRow key={lot.key} lot={lot} />
      ))}
    </List>
  );
}
