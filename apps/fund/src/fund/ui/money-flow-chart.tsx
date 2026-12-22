"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { Text } from "@tuja/ui/components/text";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { border, rhythm, space } from "@tuja/ui/tokens.stylex";
import type { ReactNode } from "react";
import {
  moneyFlow,
  type MoneyFlowBook,
  type MoneyStep,
} from "../scoreboard/money-flow.ts";
import { formatMoney } from "./format-money.ts";
import { useDisplayDate } from "./today.tsx";
import { toneOf } from "./tone-of.ts";
import { useFundNow, type FundNowFigures } from "./use-fund-now.ts";

const styles = stylex.create({
  rows: {
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr) auto",
    columnGap: rhythm.item,
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  row: {
    display: "grid",
    gridColumn: "1 / -1",
    gridTemplateColumns: "subgrid",
    alignItems: "center",
    gridTemplateRows: "minmax(2.75rem, auto)",
  },
  total: {
    borderBlockStartWidth: border.size_1,
    borderBlockStartStyle: "solid",
    borderBlockStartColor: color.border,
  },
  wide: { gridColumn: "1 / span 2" },
  value: { gridColumn: "3", textAlign: "end" },
  // It belongs to the bar above it, whose row leaves space for the next bar.
  under: { gridColumn: "1 / -1", marginBlockStart: `calc(-1 * ${space._1})` },
  track: { position: "relative", alignSelf: "stretch" },
  bar: {
    position: "absolute",
    insetBlock: "calc(50% - 0.625rem)",
    minInlineSize: "3px",
  },
  gain: { backgroundColor: color.success },
  cost: { backgroundColor: color.destructive },
  gainAt: (start: string, inlineSize: string) => ({
    insetInlineStart: start,
    inlineSize,
  }),
  costAt: (end: string, inlineSize: string) => ({
    insetInlineEnd: end,
    inlineSize,
  }),
  zero: {
    position: "absolute",
    insetBlock: 0,
    inlineSize: border.size_1,
    backgroundColor: color.border,
  },
  at: (start: string) => ({ insetInlineStart: start }),
});

function percent(share: number): string {
  return `${(share * 100).toFixed(2)}%`;
}

/** A row that gives the money at one moment, or money that came in or went out, with no bar. */
function MoneyRow({
  value,
  isTotal = false,
  children,
}: {
  value: ReactNode;
  isTotal?: boolean;
  children: ReactNode;
}) {
  return (
    <li css={[styles.row, isTotal && styles.total]}>
      <Text as="span" weight="semibold" css={styles.wide}>
        {children}
      </Text>
      <Text as="span" weight="semibold" numeric css={styles.value}>
        {value}
      </Text>
    </li>
  );
}

function StepName({ kind }: Pick<MoneyStep, "kind">) {
  switch (kind) {
    case "prices":
      return t({ en: "Price moves", zh: "持仓涨跌" });
    case "dividends":
      return t({ en: "Net dividends", zh: "税后股息" });
    case "commissions":
      return t({ en: "Commissions", zh: "手续费" });
    case "team":
      return t({ en: "The team", zh: "团队费用" });
  }
}

/** One step, its bar hanging from where the last one ended. `low` and `high` are the ends of the scale. */
function StepRow({
  step: { kind, amount, from, to },
  low,
  high,
  children,
}: {
  step: MoneyStep;
  low: number;
  high: number;
  children?: ReactNode;
}) {
  const placeOf = (made: number) => (made - low) / (high - low);
  const size = percent(Math.abs(placeOf(to) - placeOf(from)));
  return (
    <li css={styles.row}>
      <Text as="span" tone="muted">
        <StepName kind={kind} />
      </Text>
      <span aria-hidden css={styles.track}>
        {low < 0 ? (
          <span css={[styles.zero, styles.at(percent(placeOf(0)))]} />
        ) : null}
        <span
          css={[
            corner.radius_1,
            styles.bar,
            amount > 0
              ? [styles.gain, styles.gainAt(percent(placeOf(from)), size)]
              : [styles.cost, styles.costAt(percent(1 - placeOf(from)), size)],
          ]}
        />
      </span>
      <Text
        as="span"
        weight="semibold"
        tone={toneOf(amount, 2)}
        numeric
        css={styles.value}
      >
        {formatMoney(amount, { signed: true })}
      </Text>
      {children}
    </li>
  );
}

/**
 * How the fund got from its value at the start to its value now: a bar for
 * each thing that made it money or cost it money, at the closes until
 * `LivePrices` has the latest prices. Money put in later is no profit, so it
 * has a line and no bar.
 */
export function MoneyFlowChart({
  fund,
  book,
}: {
  fund: FundNowFigures;
  book: MoneyFlowBook & {
    /** The date of the close that the fund's record starts from. */
    startedAt: string;
    /** After commissions. */
    realisedPnl: number;
  };
}) {
  const displayDay = useDisplayDate();
  const { nav, teamExpenses } = useFundNow(fund);
  const { added, steps, value } = moneyFlow({ ...book, nav, teamExpenses });
  const places = steps.map(({ to }) => to);
  const low = Math.min(0, ...places);
  const high = Math.max(0, ...places);
  const realised = t({
    en: "Shares sold: {usd}, after commissions",
    zh: "其中已卖出的 {usd}，已扣手续费",
  });
  return (
    <ul css={styles.rows}>
      <MoneyRow value={formatMoney(book.startValue)}>
        {t({ en: "At the {date} close", zh: "{date}收盘起步" }).replace(
          "{date}",
          displayDay(book.startedAt),
        )}
      </MoneyRow>
      {added === 0 ? null : (
        <MoneyRow value={formatMoney(added, { signed: true })}>
          {added > 0
            ? t({ en: "Money put in later", zh: "后来存入" })
            : t({ en: "Money taken out", zh: "后来取出" })}
        </MoneyRow>
      )}
      {steps.map((step) => (
        <StepRow key={step.kind} step={step} low={low} high={high}>
          {step.kind === "prices" && book.realisedPnl !== 0 ? (
            <Text
              as="span"
              look="bodySmall"
              tone="muted"
              numeric
              css={styles.under}
            >
              {realised.replace(
                "{usd}",
                formatMoney(book.realisedPnl, { signed: true }),
              )}
            </Text>
          ) : null}
        </StepRow>
      ))}
      <MoneyRow isTotal value={formatMoney(value)}>
        {t({ en: "Now", zh: "现在" })}
      </MoneyRow>
    </ul>
  );
}
