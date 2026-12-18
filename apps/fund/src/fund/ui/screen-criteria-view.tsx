"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import { useLocale } from "@tuja/i18n/use-locale";
import { Anchor } from "@tuja/ui/components/anchor";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { Divider } from "@tuja/ui/components/divider";
import { Heading } from "@tuja/ui/components/heading";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Section, type SectionLevel } from "@tuja/ui/components/section";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { Fragment } from "react";
import { TeamText } from "#src/translation/team-text.tsx";
import type { ScreenCondition } from "../market/types.ts";
import type { ScreenMeasure } from "../runner/runner-tool-inputs.ts";
import type { ScreenCriteriaRecord } from "../views/load-screen-criteria.ts";
import { marketToday } from "../views/market-today.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";

type Unit = "pct" | "usd" | "times";

const plainNumber = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
});

function numberText(value: number): string {
  const text = plainNumber.format(Math.abs(value));
  return value < 0 ? `−${text}` : text;
}

/** `USD 1bn`, `USD 250m`; `10 亿美元`, `2.5 亿美元`. */
function marketValueText(usd: number, locale: SupportedLocale): string {
  if (locale === "zh") {
    if (usd >= 1e8) return `${numberText(usd / 1e8)} 亿美元`;
    if (usd >= 1e4) return `${numberText(usd / 1e4)} 万美元`;
    return `${numberText(usd)} 美元`;
  }
  if (usd >= 1e9) return `USD ${numberText(usd / 1e9)}bn`;
  if (usd >= 1e6) return `USD ${numberText(usd / 1e6)}m`;
  return formatMoney(usd, { whole: true });
}

function valueText(value: number, unit: Unit, locale: SupportedLocale) {
  switch (unit) {
    case "pct":
      return `${numberText(value)}%`;
    case "usd":
      return marketValueText(value, locale);
    case "times":
      return numberText(value);
  }
}

function useScreenTexts() {
  const locale = useLocale();
  const measures: Record<ScreenMeasure, { label: string; unit: Unit }> = {
    market_value_usd: {
      label: t({ en: "Market value", zh: "市值" }),
      unit: "usd",
    },
    return_on_capital_pct: {
      label: t({ en: "Return on capital", zh: "资本回报率" }),
      unit: "pct",
    },
    return_on_equity_pct: {
      label: t({ en: "Return on equity", zh: "净资产收益率" }),
      unit: "pct",
    },
    gross_margin_pct: {
      label: t({ en: "Gross margin", zh: "毛利率" }),
      unit: "pct",
    },
    ebitda_margin_pct: {
      label: t({ en: "EBITDA margin", zh: "EBITDA 利润率" }),
      unit: "pct",
    },
    net_margin_pct: {
      label: t({ en: "Net margin", zh: "净利率" }),
      unit: "pct",
    },
    revenue_growth_pct: {
      label: t({ en: "Revenue growth", zh: "营收增长" }),
      unit: "pct",
    },
    quarterly_revenue_growth_pct: {
      label: t({
        en: "Latest quarter's revenue growth",
        zh: "最近一季营收同比增长",
      }),
      unit: "pct",
    },
    eps_growth_pct: {
      label: t({ en: "EPS growth", zh: "每股收益增长" }),
      unit: "pct",
    },
    ev_to_ebit: { label: t({ en: "EV/EBIT", zh: "EV/EBIT" }), unit: "times" },
    ev_to_ebitda: {
      label: t({ en: "EV/EBITDA", zh: "EV/EBITDA" }),
      unit: "times",
    },
    ev_to_revenue: {
      label: t({ en: "EV/Revenue", zh: "EV/营收" }),
      unit: "times",
    },
    price_to_earnings: {
      label: t({ en: "P/E", zh: "市盈率" }),
      unit: "times",
    },
    price_to_book: { label: t({ en: "P/B", zh: "市净率" }), unit: "times" },
    net_debt_to_ebitda: {
      label: t({ en: "Net debt/EBITDA", zh: "净负债/EBITDA" }),
      unit: "times",
    },
    year_change_pct: {
      label: t({ en: "52-week change", zh: "52 周涨跌" }),
      unit: "pct",
    },
  };
  const above = t({
    en: "{measure} above {value}",
    zh: "{measure} 高于 {value}",
  });
  const below = t({
    en: "{measure} below {value}",
    zh: "{measure} 低于 {value}",
  });
  const between = t({
    en: "{measure} between {low} and {high}",
    zh: "{measure} 介于 {low} 和 {high} 之间",
  });
  const moved = t({
    en: "Moved {pct} or more in a day",
    zh: "单日涨跌 {pct} 以上",
  });
  const movedAbove = t({
    en: "Moved {pct} or more in a day, market value above {value}",
    zh: "单日涨跌 {pct} 以上，市值高于 {value}",
  });

  return {
    condition({ measure, above: low, below: high }: ScreenCondition): string {
      const { label, unit } = measures[measure];
      const value = (n: number) => valueText(n, unit, locale);
      if (low !== null && high !== null) {
        return between
          .replace("{measure}", label)
          .replace("{low}", value(low))
          .replace("{high}", value(high));
      }
      if (low !== null) {
        return above.replace("{measure}", label).replace("{value}", value(low));
      }
      return below
        .replace("{measure}", label)
        .replace("{value}", value(high ?? 0));
    },
    sharpMove(version: ScreenCriteriaRecord): string {
      const pct = `${numberText(version.moverMovePct)}%`;
      return version.moverMinMarketValueUsd === 0
        ? moved.replace("{pct}", pct)
        : movedAbove
            .replace("{pct}", pct)
            .replace(
              "{value}",
              marketValueText(version.moverMinMarketValueUsd, locale),
            );
    },
  };
}

function useSetOnText(version: ScreenCriteriaRecord): string {
  const locale = useLocale();
  return t({ en: "Set {date}", zh: "{date}设定" }).replace(
    "{date}",
    displayDate(marketToday(new Date(version.writtenAt)), locale, "dayYear"),
  );
}

function JournalLink({ teamSessionId }: { teamSessionId: string | null }) {
  const locale = useLocale();
  if (teamSessionId === null) return null;
  return (
    <Anchor
      href={getLocalePath(`/journal/${teamSessionId}`, locale)}
      newTabLabel=""
      tone="muted"
      linkComponent={TabViewLink}
    >
      {t({ en: "The session's journal", zh: "那次工作的记录" })}
    </Anchor>
  );
}

/** A version's conditions, what counts as a sharp move, and the portfolio manager's reason. */
function VersionBody({
  version,
  level,
}: {
  version: ScreenCriteriaRecord;
  level: SectionLevel;
}) {
  const texts = useScreenTexts();
  return (
    <>
      <Section
        level={level}
        title={t({
          en: "A stock must meet every condition",
          zh: "股票须同时满足这些条件",
        })}
      >
        <List>
          {version.conditions.map((condition, index) => (
            <ListRow key={index} wrap>
              {texts.condition(condition)}
            </ListRow>
          ))}
        </List>
      </Section>
      <Section
        level={level}
        title={t({ en: "What counts as a sharp move", zh: "怎样算大幅涨跌" })}
      >
        <Text>{texts.sharpMove(version)}</Text>
      </Section>
      <Section
        level={level}
        title={t({
          en: "The portfolio manager's reason",
          zh: "基金经理的理由",
        })}
      >
        <Text>
          <TeamText>{version.reason}</TeamText>
        </Text>
      </Section>
    </>
  );
}

function CurrentVersion({ version }: { version: ScreenCriteriaRecord }) {
  const setOn = useSetOnText(version);
  return (
    <div css={stack.group}>
      <VersionBody version={version} level={3} />
      <Text look="bodySmall" tone="muted">
        <MetaLine
          facts={[
            setOn,
            <JournalLink key="journal" teamSessionId={version.teamSessionId} />,
          ]}
        />
      </Text>
    </div>
  );
}

function EarlierVersion({ version }: { version: ScreenCriteriaRecord }) {
  const setOn = useSetOnText(version);
  return (
    <div css={stack.group}>
      <Heading level={3} look="h4">
        {setOn}
      </Heading>
      <VersionBody version={version} level={4} />
      {version.teamSessionId === null ? null : (
        <Text look="bodySmall" tone="muted">
          <JournalLink teamSessionId={version.teamSessionId} />
        </Text>
      )}
    </div>
  );
}

/** Every version of the screen's conditions, newest first: the current one in full, and the earlier ones behind one press. */
export function ScreenCriteriaView({
  versions,
}: {
  versions: readonly ScreenCriteriaRecord[];
}) {
  const current = versions.at(0);
  const earlier = versions.slice(1);
  if (current === undefined) {
    return (
      <Text tone="muted">
        {t({
          en: "The portfolio manager has not set the screen's conditions yet.",
          zh: "基金经理还没有设定筛选条件。",
        })}
      </Text>
    );
  }
  return (
    <>
      <CurrentVersion version={current} />
      {earlier.length === 0 ? null : (
        <Disclosure
          look="card"
          summary={t({
            en: "Earlier versions: {count}",
            zh: "以前的版本：{count} 版",
          }).replace("{count}", String(earlier.length))}
        >
          <div css={stack.group}>
            {earlier.map((version, index) => (
              <Fragment key={version.id}>
                {index === 0 ? null : <Divider />}
                <EarlierVersion version={version} />
              </Fragment>
            ))}
          </div>
        </Disclosure>
      )}
    </>
  );
}
