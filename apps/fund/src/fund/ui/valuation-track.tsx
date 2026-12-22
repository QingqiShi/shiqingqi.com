"use client";

import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { color } from "@tuja/ui/color.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { font, space } from "@tuja/ui/tokens.stylex";
import type { ScenariosRecord } from "../decisions/case-record.ts";
import { formatMoney } from "./format-money.ts";

const styles = stylex.create({
  track: {
    position: "relative",
    paddingBlockStart: "1.75rem",
    paddingBlockEnd: "1.75rem",
  },
  bar: {
    blockSize: space._1,
    backgroundImage: `linear-gradient(to right, ${color.destructive}, ${color.border} 45%, ${color.success})`,
  },
  tick: {
    position: "absolute",
    insetBlockStart: "50%",
    inlineSize: "4px",
    blockSize: space._4,
    backgroundColor: color.foreground,
    outlineWidth: "2px",
    outlineStyle: "solid",
    outlineColor: color.background,
    transform: "translate(-50%, -50%)",
  },
  at: (percent: string) => ({ insetInlineStart: percent }),
  label: {
    position: "absolute",
    whiteSpace: "nowrap",
  },
  now: {
    insetBlockStart: 0,
    fontWeight: font.weight_6,
    transform: "translateX(-50%)",
  },
  under: { insetBlockEnd: 0, color: color.mutedForeground },
  low: { insetInlineStart: 0 },
  base: { transform: "translateX(-50%)" },
  high: { insetInlineEnd: 0 },
});

function within(value: number, least: number, most: number): number {
  return Math.min(Math.max(value, least), most);
}

/** The manager's three prices for a stock and the price now, on one line from the low one to the high one. */
export function ValuationTrack({
  scenarios,
  price: today,
}: {
  scenarios: ScenariosRecord;
  /** The price now, in the share units of the scenarios; null when none is known. */
  price: number | null;
}) {
  const low = scenarios.downside.price;
  const base = scenarios.base.price;
  const high = scenarios.upside.price;
  const span = high - low;
  const placeOf = (price: number) =>
    span <= 0 ? 50 : within(((price - low) / span) * 100, 0, 100);
  const text = (price: number) => formatMoney(price, { whole: price >= 20 });
  const lowText = t({ en: "Low {price}", zh: "差 {price}" }).replace(
    "{price}",
    text(low),
  );
  const baseText = t({ en: "Base {price}", zh: "基准 {price}" }).replace(
    "{price}",
    text(base),
  );
  const highText = t({ en: "High {price}", zh: "好 {price}" }).replace(
    "{price}",
    text(high),
  );
  const nowText = t({ en: "Now {price}", zh: "现价 {price}" });
  const now = today === null ? null : placeOf(today);
  const label = [typeRole.caption, typeModifier.numeric, styles.label];
  return (
    <div css={styles.track}>
      <div css={[corner.radius_round, styles.bar]} />
      {now === null || today === null ? null : (
        <>
          <span
            css={[
              label,
              styles.now,
              styles.at(`${String(within(now, 14, 86))}%`),
            ]}
          >
            {nowText.replace("{price}", formatMoney(today))}
          </span>
          <span
            aria-hidden
            css={[
              corner.radius_round,
              styles.tick,
              styles.at(`${String(within(now, 1, 99))}%`),
            ]}
          />
        </>
      )}
      <span css={[label, styles.under, styles.low]}>{lowText}</span>
      <span
        css={[
          label,
          styles.under,
          styles.base,
          styles.at(`${String(within(placeOf(base), 34, 66))}%`),
        ]}
      >
        {baseText}
      </span>
      <span css={[label, styles.under, styles.high]}>{highText}</span>
    </div>
  );
}
