"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { TeamText } from "#src/translation/team-text.tsx";
import type {
  Difference,
  IdealItem,
  ViewWeights,
} from "../decisions/decisions-schema.ts";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";
import { TeamProse } from "./team-prose.tsx";
import { ViewTitle } from "./view-title.tsx";

export interface IdealPortfolioData {
  items: IdealItem[];
  rationale: string;
  viewWeights: ViewWeights | null;
  differences: Difference[] | null;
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
        resolution.kind === "order" ? (
          t({ en: "Acted on with an order", zh: "已下单处理" })
        ) : (
          <TeamText>{resolution.reason}</TeamText>
        )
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

function ViewWeightsSection({
  weights,
  viewTitles,
}: {
  weights: ViewWeights;
  viewTitles: Readonly<Record<string, string>>;
}) {
  const dropped = t({ en: "Dropped", zh: "已放弃" });
  return (
    <Section
      level={2}
      title={t({
        en: "How much rides on each view",
        zh: "每条大判断上押了多少",
      })}
    >
      <List form="plain">
        {weights.byView.map((entry) => (
          <ListRow
            key={entry.view}
            wrap
            value={pct(entry.weight)}
            trailing={
              entry.held ? undefined : (
                <Badge size="sm" intent="neutral">
                  {dropped}
                </Badge>
              )
            }
          >
            <ViewTitle name={entry.view} title={viewTitles[entry.view]} />
          </ListRow>
        ))}
        <ListRow value={pct(weights.onNoView)}>
          {t({ en: "On no view", zh: "不依据任何判断" })}
        </ListRow>
      </List>
    </Section>
  );
}

/** A session's ideal portfolio, why it follows from the views, the weight on each view, and how each difference from the fund was settled. */
export function IdealPortfolioView({
  ideal,
  viewTitles,
}: {
  ideal: IdealPortfolioData;
  viewTitles: Readonly<Record<string, string>>;
}) {
  const invested = ideal.items.reduce((sum, item) => sum + item.weight, 0);
  return (
    <>
      <Section
        level={2}
        title={t({ en: "Ideal portfolio", zh: "理想组合" })}
        description={t({
          en: "What the manager would build if the fund were all cash.",
          zh: "假如基金全是现金，经理会怎么搭配。",
        })}
      >
        <TeamProse>{ideal.rationale}</TeamProse>
        <List form="plain">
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
      {ideal.viewWeights === null ? null : (
        <ViewWeightsSection
          weights={ideal.viewWeights}
          viewTitles={viewTitles}
        />
      )}
      {ideal.differences === null ? null : (
        <Section
          level={2}
          title={t({ en: "Differences from the fund", zh: "与当前持仓的差异" })}
        >
          {ideal.differences.length === 0 ? (
            <Text look="bodySmall" tone="muted">
              {t({
                en: "The ideal portfolio and the fund were both all cash.",
                zh: "理想组合和基金都是全现金。",
              })}
            </Text>
          ) : (
            <List form="plain">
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
