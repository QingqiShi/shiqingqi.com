"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Card } from "@tuja/ui/components/card";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import type { Difference, IdealItem } from "../decisions/decisions-schema.ts";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";

export interface IdealPortfolioData {
  items: IdealItem[];
  marketView: string;
  differences: Difference[] | null;
  weightsWithheldUntilWritten: boolean;
}

function pct(weight: number): string {
  return formatPercent(weight * 100);
}

function DifferenceRow({ difference }: { difference: Difference }) {
  const locale = useLocale();
  const { resolution } = difference;
  return (
    <ListRow
      wrap
      detail={
        resolution.kind === "order"
          ? t({ en: "Acted on with an order", zh: "已下单处理" })
          : resolution.reason
      }
      extra={
        resolution.kind === "order"
          ? undefined
          : t({
              en: "Act or look again by {date}",
              zh: "{date}前处理或复查",
            }).replace(
              "{date}",
              displayDate(resolution.reviewBy, locale, "dayYear"),
            )
      }
      value={t({ en: "{now} → {ideal}", zh: "{now} → {ideal}" })
        .replace("{now}", pct(difference.currentWeight))
        .replace("{ideal}", pct(difference.idealWeight))}
      valueDetail={t({ en: "now → ideal", zh: "当前 → 理想" })}
    >
      {difference.symbol}
    </ListRow>
  );
}

/** A session's ideal portfolio, the market view it was written with, and how each difference from the fund was settled. */
export function IdealPortfolioView({ ideal }: { ideal: IdealPortfolioData }) {
  const invested = ideal.items.reduce((sum, item) => sum + item.weight, 0);
  return (
    <>
      <Section
        level={2}
        look="heading"
        title={t({ en: "Ideal portfolio", zh: "理想组合" })}
        description={
          ideal.weightsWithheldUntilWritten
            ? t({
                en: "What the portfolio manager would build if the fund were all cash, written from the cases. Until it was written, the team's tools did not show the fund's current weights.",
                zh: "假如基金全是现金，基金经理会怎么搭组合。它根据投资论点写成；写完之前，团队的工具不显示基金当前各股的仓位。",
              })
            : t({
                en: "What the portfolio manager would build if the fund were all cash, written from the cases before comparing with the fund.",
                zh: "假如基金全是现金，基金经理会怎么搭组合。它根据投资论点写成，写完才与基金当前持仓对比。",
              })
        }
      >
        <Card>
          <Text look="body">{ideal.marketView}</Text>
        </Card>
        <List>
          {ideal.items.map((item) => (
            <ListRow key={item.symbol} value={pct(item.weight)}>
              {item.symbol}
            </ListRow>
          ))}
          <ListRow value={pct(Math.max(0, 1 - invested))}>
            {t({ en: "Cash", zh: "现金" })}
          </ListRow>
        </List>
      </Section>
      {ideal.differences === null ? null : (
        <Section
          level={2}
          look="heading"
          title={t({ en: "Differences from the fund", zh: "与当前持仓的差异" })}
          description={t({
            en: "Each stock in the ideal portfolio or in the fund, and how the portfolio manager settled it: with an order, or with a reason and a date.",
            zh: "理想组合或当前持仓里的每只股票，以及基金经理如何处理：下单，或写明理由和日期。",
          })}
        >
          {ideal.differences.length === 0 ? (
            <Text look="bodySmall" tone="muted">
              {t({
                en: "The ideal portfolio and the fund were both all cash.",
                zh: "理想组合和基金都是全现金。",
              })}
            </Text>
          ) : (
            <List>
              {ideal.differences.map((difference) => (
                <DifferenceRow
                  key={difference.symbol}
                  difference={difference}
                />
              ))}
            </List>
          )}
        </Section>
      )}
    </>
  );
}
