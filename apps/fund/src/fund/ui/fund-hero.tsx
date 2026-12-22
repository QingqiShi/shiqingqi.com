"use client";

import { GearSixIcon } from "@phosphor-icons/react/dist/ssr/GearSix";
import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { Button } from "@tuja/ui/components/button";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { corner } from "@tuja/ui/primitives/corner.stylex";
import { pageGutter } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { typeModifier, typeRole } from "@tuja/ui/primitives/type.stylex";
import { tabViewWidth } from "@tuja/ui/primitives/view-width.stylex";
import { rhythm, space } from "@tuja/ui/tokens.stylex";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SETTINGS } from "#src/shell/next-trail.ts";
import { roundTenth } from "../decisions/annualised-return-pct.ts";
import { netOfExpenses } from "../team-expenses/net-of-expenses.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";
import { useBasisLabel } from "./live-prices.tsx";
import { NavPlot, usePointLabel, type ChartPoint } from "./nav-plot.tsx";
import { toneOf } from "./tone-of.ts";
import { useChartPoints } from "./use-chart-points.ts";
import { useFundNow, type FundNowFigures } from "./use-fund-now.ts";

export interface HeroFund extends FundNowFigures {
  /** The date of the closes that value it; null when it holds no stock. */
  close: string | null;
  /** The fund's start (`FundStart`); null before it, when the hero shows the account with no return. */
  startedOn: string | null;
  points: readonly ChartPoint[];
}

const NOTHING: FundNowFigures = {
  nav: 0,
  teamExpenses: 0,
  returnPct: null,
  benchmarkPct: null,
};

const PHONE = "@container (width < 44rem)";

const styles = stylex.create({
  hero: { minInlineSize: 0 },
  top: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    columnGap: rhythm.item,
  },
  link: { color: "inherit", textDecoration: "none", minInlineSize: 0 },
  // The sidebar and the rail hold the link to Settings. The margins set the icon level with the date and on the page's edge.
  gear: {
    flexShrink: 0,
    marginBlockStart: `calc(-1 * ${space._1})`,
    marginInlineEnd: `calc(-1 * ${space._2})`,
    display: { default: null, [tabViewWidth.fromRail]: "none" },
  },
  // On a phone the line runs to both edges of the screen.
  line: {
    marginInlineStart: {
      default: null,
      [PHONE]: `calc(-1 * ${pageGutter.inlineStart})`,
    },
    marginInlineEnd: {
      default: null,
      [PHONE]: `calc(-1 * ${pageGutter.inlineEnd})`,
    },
  },
});

/** The return and how far it is from the S&P 500's, in one sentence. */
function ReturnLine({
  returnPct,
  benchmarkPct,
}: {
  returnPct: number | null;
  benchmarkPct: number | null;
}) {
  const texts = {
    alone: t({ en: "{pct} since the start", zh: "{pct}，起步以来" }),
    level: t({
      en: "{pct}, level with the S&P 500",
      zh: "{pct}，与标普 500 持平",
    }),
    ahead: t({
      en: "{pct}, {gap} points ahead of the S&P 500",
      zh: "{pct}，比标普 500 多 {gap} 个百分点",
    }),
    behind: t({
      en: "{pct}, {gap} points behind the S&P 500",
      zh: "{pct}，比标普 500 少 {gap} 个百分点",
    }),
  };
  if (returnPct === null) return null;
  // Taken from the rounded returns, so that it agrees with the two figures on the next page.
  const gap =
    benchmarkPct === null
      ? null
      : roundTenth(roundTenth(returnPct) - roundTenth(benchmarkPct));
  const sentence =
    gap === null
      ? texts.alone
      : gap === 0
        ? texts.level
        : gap > 0
          ? texts.ahead
          : texts.behind;
  const tone = toneOf(returnPct, 1);
  return (
    <Text as="p" look="body" tone="muted" numeric measure="none">
      <Text as="span" look="body" weight="semibold" numeric tone={tone}>
        {formatPercent(returnPct, { signed: true })}
      </Text>
      {sentence
        .replace("{pct}", "")
        .replace("{gap}", Math.abs(gap ?? 0).toFixed(1))}
    </Text>
  );
}

/** The link to Settings on a phone, whose tab bar has no room for it. */
function SettingsGear() {
  return (
    <div css={styles.gear}>
      <Button
        href={getLocalePath(SETTINGS, useLocale())}
        linkComponent={TabViewLink}
        look="ghost"
        size="sm"
        icon={<GearSixIcon weight="bold" />}
        aria-label={t({ en: "Settings", zh: "设置" })}
      />
    </div>
  );
}

/**
 * The fund at a glance: its value, its return against the S&P 500, and its
 * line. The figures use the closes until `LivePrices` has the latest prices.
 * While the user reads one day of the line, the figures are that day's. A
 * press on any of it opens the fund's account. `fund` is null while the fund
 * has no cash.
 */
export function FundHero({ fund }: { fund: HeroFund | null }) {
  const locale = useLocale();
  const router = useRouter();
  const [active, setActive] = useState<number | null>(null);
  const now = useFundNow(fund ?? NOTHING);
  const basis = useBasisLabel();
  const pointLabel = usePointLabel();
  const { points, live: livePoint } = useChartPoints(fund?.points ?? []);
  const href = getLocalePath("/account", locale);
  if (fund === null) {
    return (
      <div css={styles.top}>
        <Text as="p" look="body" tone="muted">
          {t({ en: "The fund has no cash yet.", zh: "基金还没有资金。" })}
        </Text>
        <SettingsGear />
      </div>
    );
  }
  const read =
    active === null || points[active] === livePoint
      ? undefined
      : points[active];
  const shown = read ?? now;
  const hasLine = fund.startedOn !== null && fund.points.length >= 2;
  return (
    <div css={[stack.item, styles.hero]}>
      <div css={styles.top}>
        <RouterLink
          href={href}
          {...stylex.props(
            stack.tight,
            corner.radius_2,
            a11y.focusRing,
            styles.link,
          )}
        >
          <Text as="p" look="bodySmall" tone="muted" numeric measure="none">
            {read === undefined
              ? basis(fund.close)
              : pointLabel(read, "weekday", fund.close)}
          </Text>
          <span css={[typeRole.display, typeModifier.numeric]}>
            {formatMoney(netOfExpenses(shown.nav, shown.teamExpenses))}
          </span>
          {fund.startedOn === null ? (
            <Text as="p" look="bodySmall" tone="muted">
              {t({
                en: "The fund starts at the team's first session. Its return counts from the close before it.",
                zh: "基金从团队的第一次工作起步，收益从那之前的收盘价算起。",
              })}
            </Text>
          ) : (
            <ReturnLine
              returnPct={shown.returnPct}
              benchmarkPct={shown.benchmarkPct}
            />
          )}
        </RouterLink>
        <SettingsGear />
      </div>
      {hasLine ? (
        <div css={styles.line}>
          <NavPlot
            form="line"
            points={points}
            active={active}
            onActive={setActive}
            onOpen={() => {
              router.push(href);
            }}
          />
        </div>
      ) : fund.startedOn === null ? null : (
        <Text as="p" look="bodySmall" tone="muted">
          {t({
            en: "The line starts after the fund's second close.",
            zh: "基金有两个收盘价之后，走势线就会出现。",
          })}
        </Text>
      )}
    </div>
  );
}
