"use client";

import { ArrowsSplitIcon } from "@phosphor-icons/react/dist/ssr/ArrowsSplit";
import { GitForkIcon } from "@phosphor-icons/react/dist/ssr/GitFork";
import { t } from "@tuja/i18n";
import { Badge } from "@tuja/ui/components/badge";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { Text } from "@tuja/ui/components/text";
import { cluster, stack } from "@tuja/ui/primitives/stack.stylex";
import { formatShares } from "../orders/format-price.ts";
import type { PositionView } from "../views/position-views.ts";
import { formatMoney } from "./format-money.ts";
import { useBasisLabel } from "./live-prices.tsx";
import { SellableBadges } from "./sellable-badges.tsx";
import { useDisplayDate } from "./today.tsx";
import { useLivePosition } from "./use-live-position.ts";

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
  const displayDate = useDisplayDate();
  return (
    <>
      {position.fromSpinOff === null ? null : (
        <Badge size="sm" intent="info" icon={<GitForkIcon weight="bold" />}>
          {t({
            en: "Spin-off of {parent}, {date}",
            zh: "{parent} 分拆所得，{date}",
          })
            .replace("{parent}", position.fromSpinOff.parent)
            .replace("{date}", displayDate(position.fromSpinOff.date))}
        </Badge>
      )}
    </>
  );
}

/** What the user should know about the shares without a press. */
export function PositionNotes({ position }: { position: PositionView }) {
  if (position.unconfirmedSplit === null && position.fromSpinOff === null) {
    return null;
  }
  return (
    <div css={cluster.tight}>
      <UnconfirmedSplitBadge kind={position.unconfirmedSplit} />
      <SpinOffBadges position={position} />
    </div>
  );
}

/** What the fund holds of a stock: the shares, their cost, their price and their value, and when they can be sold. `startClose` is the date of the close before the fund's start. */
export function PositionFigures({
  position: atClose,
  close,
  startClose,
}: {
  position: PositionView;
  /** The date of the closes that value the fund. */
  close: string | null;
  startClose: string | null;
}) {
  const position = useLivePosition(atClose);
  const displayDate = useDisplayDate();
  const basis = useBasisLabel()(close);
  return (
    <div css={stack.item}>
      <StatGroup look="plain" columns="content">
        <Stat
          label={t({ en: "Shares", zh: "股数" })}
          value={formatShares(position.quantity)}
        />
        <Stat
          label={t({ en: "Average cost", zh: "均价" })}
          value={position.averageCostText}
        />
        <Stat
          label={t({ en: "Value", zh: "市值" })}
          value={formatMoney(position.value)}
        />
        <Stat
          label={t({ en: "Last price", zh: "现价" })}
          value={position.lastText}
          detail={basis}
        />
      </StatGroup>
      {position.heldAtStart && startClose !== null ? (
        <Text as="p" look="bodySmall" tone="muted" measure="none">
          {t({
            en: "Shares held at the fund's start cost their close of {date}.",
            zh: "基金起步时已持有的股票，成本按 {date}的收盘价计。",
          }).replace("{date}", displayDate(startClose))}
        </Text>
      ) : null}
      <div css={cluster.tight}>
        <SellableBadges sellable={position.sellable} />
      </div>
    </div>
  );
}
