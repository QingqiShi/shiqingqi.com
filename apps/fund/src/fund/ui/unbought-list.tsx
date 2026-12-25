"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { Text } from "@tuja/ui/components/text";
import { align, shrink } from "@tuja/ui/primitives/flex.stylex";
import { row } from "@tuja/ui/primitives/stack.stylex";
import { typeRole } from "@tuja/ui/primitives/type.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type { UnboughtStock } from "../views/load-research.ts";
import { displayDate, isYearAway } from "./display-date.ts";
import { FirstRows } from "./first-rows.tsx";
import { FirstSentence, type TextOpening } from "./first-sentence.tsx";
import { PathRow } from "./path-row.tsx";
import { stockPagePath } from "./stock-page-path.ts";

const SHOWN_FIRST = 6;

interface UnboughtRow extends Omit<UnboughtStock, "reason"> {
  /** The opening of the reason, for a case without a conclusion. */
  opening: TextOpening | null;
}

/** What the fund does with a stock that it has not bought: buy it, wait for a date, or only watch it. */
function TurnText({
  stock: { isToBuy, nextCheckBy },
  today,
}: {
  stock: Pick<UnboughtRow, "isToBuy" | "nextCheckBy">;
  today: string;
}) {
  const locale = useLocale();
  if (isToBuy) return t({ en: "To buy", zh: "想买" });
  if (nextCheckBy === null) return t({ en: "Watching", zh: "在关注" });
  return (
    nextCheckBy < today
      ? t({ en: "Due {date}", zh: "{date}已到" })
      : t({ en: "Waits for {date}", zh: "等 {date}" })
  ).replace(
    "{date}",
    displayDate(
      nextCheckBy,
      locale,
      isYearAway(nextCheckBy, today) ? "dayYear" : "day",
    ),
  );
}

function StockRow({ stock, today }: { stock: UnboughtRow; today: string }) {
  const { symbol, name, conclusion, opening } = stock;
  const why =
    conclusion !== null ? (
      <TeamText lines={3}>{conclusion}</TeamText>
    ) : opening !== null ? (
      <FirstSentence of={opening} lines={3} />
    ) : null;
  return (
    <PathRow
      path={stockPagePath(symbol)}
      caret={false}
      value={
        <Text as="span" look="bodySmall" tone="muted" numeric>
          <TurnText stock={stock} today={today} />
        </Text>
      }
      detail={
        why && (
          <Text as="span" look="body">
            {why}
          </Text>
        )
      }
    >
      <span css={[row.tight, align.baseline]}>
        <span css={[typeRole.h2, shrink._0]}>{symbol}</span>
        <Text as="span" look="bodySmall" tone="muted" lines={1}>
          {name}
        </Text>
      </span>
    </PathRow>
  );
}

/** The stocks that the fund wants to buy or watches, each with why, and the date that it waits for. */
export function UnboughtList({
  stocks,
  today,
}: {
  stocks: readonly UnboughtRow[];
  today: string;
}) {
  return (
    <FirstRows stocks={stocks} count={SHOWN_FIRST}>
      {(some) => (
        <List form="plain">
          {some.map((stock) => (
            <StockRow key={stock.symbol} stock={stock} today={today} />
          ))}
        </List>
      )}
    </FirstRows>
  );
}
