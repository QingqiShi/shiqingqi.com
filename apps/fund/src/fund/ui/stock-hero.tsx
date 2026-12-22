"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { Suspense, useState, type ReactNode } from "react";
import {
  scenariosNow,
  type WrittenScenarios,
} from "../decisions/scenarios-now.ts";
import type { Close } from "../types.ts";
import type { SincePass } from "../views/load-stock-case.ts";
import type { PositionView } from "../views/position-views.ts";
import type { PriceMark } from "../views/price-line-range.ts";
import type { PriceLine, PricePoint } from "../views/price-points.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent, formatReturn } from "./format-percent.ts";
import { LeadFigure } from "./lead-figure.tsx";
import { useCloseLabel } from "./live-prices.tsx";
import { PricePlot, PricePlotRoom } from "./price-plot.tsx";
import { useDisplayDate } from "./today.tsx";
import { toneOf } from "./tone-of.ts";
import { useLivePosition, usePriceNow } from "./use-live-position.ts";
import {
  usePriceReadingText,
  type PriceReading,
} from "./use-price-reading-text.ts";

const styles = stylex.create({
  // The two texts share one place, so that the line under a finger does not move when they need a different number of lines.
  quiet: { display: "grid" },
  said: { gridRow: 1, gridColumn: 1 },
  hidden: { visibility: "hidden" },
});

function Figure({
  value,
  tone,
  read,
  children,
}: {
  value: string;
  tone?: ReturnType<typeof toneOf>;
  /** The day of the line that the user reads, in words. */
  read: string | null;
  /** What the quiet line says while the user reads no day. */
  children: ReactNode;
}) {
  return (
    <LeadFigure figure={value} tone={tone}>
      <div css={styles.quiet}>
        <div css={[styles.said, read !== null && styles.hidden]}>
          {children}
        </div>
        <div css={styles.said}>{read}</div>
      </div>
    </LeadFigure>
  );
}

function HeldFigure({
  position: atClose,
  read,
}: {
  position: PositionView;
  read: string | null;
}) {
  const { pnl, pnlPct, weightPct } = useLivePosition(atClose);
  const tone = toneOf(pnl, 2);
  const texts = {
    success: t({ en: "Up {money}", zh: "赚了 {money}" }),
    destructive: t({ en: "Down {money}", zh: "亏了 {money}" }),
    default: t({ en: "No profit or loss", zh: "不赚不亏" }),
  };
  return (
    <Figure
      value={formatPercent(pnlPct, { signed: true })}
      tone={tone}
      read={read}
    >
      <MetaLine
        facts={[
          texts[tone].replace("{money}", formatMoney(Math.abs(pnl))),
          t({ en: "{pct} of the fund", zh: "占基金 {pct}" }).replace(
            "{pct}",
            formatPercent(weightPct),
          ),
        ]}
      />
    </Figure>
  );
}

/** Since when the fund passes on a stock, and how the index moved over the same time; with `hasReturn`, also how the stock did. */
export function SincePassText({
  passed: { on, returnPct, sp500Pct },
  hasReturn = false,
}: {
  passed: SincePass;
  hasReturn?: boolean;
}) {
  const since = t({
    en: "Since we passed on {date}",
    zh: "{date}放弃以来",
  }).replace("{date}", useDisplayDate()(on));
  return (
    <MetaLine
      facts={[
        hasReturn ? `${since} ${formatReturn(returnPct)}` : since,
        t({ en: "S&P 500 {pct}", zh: "同期标普 500 {pct}" }).replace(
          "{pct}",
          formatReturn(sp500Pct),
        ),
      ]}
    />
  );
}

/** The fund neither gains nor loses on the stock, so its return has no tone. */
function PassedFigure({
  passed,
  read,
}: {
  passed: SincePass;
  read: string | null;
}) {
  return (
    <Figure value={formatReturn(passed.returnPct)} read={read}>
      <SincePassText passed={passed} />
    </Figure>
  );
}

function PriceFigure({
  now,
  written,
  today,
  read,
}: {
  now: PricePoint | null;
  written: WrittenScenarios | null;
  today: string;
  read: string | null;
}) {
  const closeLabel = useCloseLabel();
  const texts = {
    none: t({ en: "No price is known yet", zh: "还没有价格" }),
    higher: t({
      en: "The manager's base price of {price} is {pct} higher",
      zh: "经理的基准价 {price}，比现价高 {pct}",
    }),
    lower: t({
      en: "The manager's base price of {price} is {pct} lower",
      zh: "经理的基准价 {price}，比现价低 {pct}",
    }),
    level: t({
      en: "At the manager's base price of {price}",
      zh: "正好在经理的基准价 {price}",
    }),
  };
  if (now === null) {
    return (
      <Figure value="—" read={read}>
        {texts.none}
      </Figure>
    );
  }
  const base =
    written === null ? null : scenariosNow(written, now, today).base.price;
  const pct = base === null ? 0 : Math.round((base / now.price - 1) * 100);
  return (
    <Figure value={formatMoney(now.price)} read={read}>
      {base === null
        ? closeLabel(now.date)
        : (pct === 0 ? texts.level : pct > 0 ? texts.higher : texts.lower)
            .replace(
              "{price}",
              formatMoney(base, { whole: Number.isInteger(base) }),
            )
            .replace("{pct}", formatPercent(Math.abs(pct), { digits: 0 }))}
    </Figure>
  );
}

/** `shown` itself while `next` is a reading of the same day, so that a pointer that moves within a day draws nothing again. */
function sameDayOr(
  shown: PriceReading | null,
  next: PriceReading | null,
): PriceReading | null {
  return shown?.date === next?.date ? shown : next;
}

/**
 * A stock at a glance: what the fund has made on it, or how it moved since
 * the fund passed on it, or its price; and its price drawn up to now, with
 * the prices that the manager expects after it. The figures of a held stock
 * use the closes until `LivePrices` has the latest prices. While the user
 * reads a day of the line, the quiet line says that day's close.
 */
export function StockHero({
  symbol,
  position,
  passed,
  latestClose,
  line,
  marks,
  written,
  today,
}: {
  symbol: string;
  /** Null when the fund does not hold the stock. */
  position: PositionView | null;
  /** Null when the current case does not pass on it. */
  passed: SincePass | null;
  /** Null when none is known. */
  latestClose: Close | null;
  line: Promise<PriceLine>;
  marks: readonly PriceMark[];
  written: WrittenScenarios | null;
  today: string;
}) {
  const [reading, setReading] = useState<PriceReading | null>(null);
  const readingText = usePriceReadingText();
  const read = reading === null ? null : readingText(reading);
  const now = usePriceNow(symbol, latestClose);
  return (
    <div css={stack.item}>
      {position !== null ? (
        <HeldFigure position={position} read={read} />
      ) : passed !== null ? (
        <PassedFigure passed={passed} read={read} />
      ) : (
        <PriceFigure now={now} written={written} today={today} read={read} />
      )}
      {now === null ? null : (
        <Suspense fallback={<PricePlotRoom hasOutcomes={written !== null} />}>
          <PricePlot
            line={line}
            marks={marks}
            now={now}
            written={written}
            today={today}
            read={reading}
            onRead={(next) => {
              setReading((shown) => sameDayOr(shown, next));
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
