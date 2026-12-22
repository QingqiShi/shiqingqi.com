"use client";

import { t } from "@tuja/i18n";
import { List } from "@tuja/ui/components/list";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import type { PositionView } from "../views/position-views.ts";
import { formatPercent } from "./format-percent.ts";
import { LinkRow } from "./link-row.tsx";
import { SignedPercent } from "./signed-percent.tsx";
import { stockPagePath } from "./stock-page-path.ts";
import { useLivePositionOf } from "./use-live-position.ts";

type Holding = Pick<PositionView, "symbol" | "name" | "weightPct" | "pnlPct">;

function HoldingRow({ holding }: { holding: Holding }) {
  const { symbol, name } = holding;
  const { weightPct, pnlPct } = useLivePositionOf(symbol) ?? holding;
  return (
    <LinkRow
      path={stockPagePath(symbol)}
      detail={t({
        en: "{name} · {pct} of the fund",
        zh: "{name} · 占 {pct}",
      })
        .replace("{pct}", formatPercent(weightPct, { digits: 0 }))
        .replace("{name}", () => name)}
      value={<SignedPercent value={pnlPct} />}
    >
      {symbol}
    </LinkRow>
  );
}

/** The stocks the fund holds, the largest first, each with its weight and its profit so far. */
export function HoldingsList({ positions }: { positions: readonly Holding[] }) {
  return (
    <Section level={2} title={t({ en: "Holdings", zh: "持有" })}>
      {positions.length === 0 ? (
        <Text as="p" look="bodySmall" tone="muted">
          {t({ en: "The fund holds no stock.", zh: "基金没有持股。" })}
        </Text>
      ) : (
        <List form="plain">
          {positions.map((holding) => (
            <HoldingRow key={holding.symbol} holding={holding} />
          ))}
        </List>
      )}
    </Section>
  );
}
