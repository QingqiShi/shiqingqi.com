"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Card } from "@tuja/ui/components/card";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { Heading } from "@tuja/ui/components/heading";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type {
  CashViewView,
  CurrentCaseView,
} from "../views/load-cases-page.ts";
import { marketToday } from "../views/market-today.ts";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";
import { LabelledFigure } from "./labelled-figure.tsx";
import { OutcomeBadge } from "./scenario-stats.tsx";
import {
  type WeightAgainstTarget,
  weightAgainstTarget,
} from "./weight-against-target.ts";

function signedPct(pct: number | null): string {
  return pct === null ? "—" : formatPercent(pct, { signed: true });
}

/** The figures of a case in one line: the base case as a yearly return, then when it was passed or the odds. */
function CaseLine({ entry }: { entry: CurrentCaseView }) {
  const locale = useLocale();
  const base = entry.scenarios.base.annualisedReturnPct;
  return (
    <MetaLine
      facts={[
        base === null
          ? null
          : t({ en: "Base {pct} a year", zh: "基准年化 {pct}" }).replace(
              "{pct}",
              signedPct(base),
            ),
        entry.decision === "pass"
          ? t({ en: "Passed {date}", zh: "{date}放弃" }).replace(
              "{date}",
              displayDate(
                marketToday(new Date(entry.writtenAt)),
                locale,
                "day",
              ),
            )
          : t({ en: "{pct} confident", zh: "把握 {pct}" }).replace(
              "{pct}",
              formatPercent(entry.confidence * 100, { digits: 0 }),
            ),
      ]}
    />
  );
}

/** The figure of an own or watch case: the latest ideal portfolio's target for the stock beside the fund's weight in it. */
function WeightFigure({ figure }: { figure: WeightAgainstTarget }) {
  return figure.kind === "weight" || figure.kind === "notInIdeal" ? (
    <LabelledFigure
      template={t({ en: "{figure} of the fund", zh: "仓位 {figure}" })}
      figure={figure.weight}
    />
  ) : (
    <LabelledFigure
      template={t({ en: "{figure} target", zh: "目标 {figure}" })}
      figure={figure.target}
    />
  );
}

/** What stands under the figure: how the weight compares with the target. */
function WeightDetail({
  figure,
}: {
  figure: Exclude<WeightAgainstTarget, { kind: "weight" }>;
}) {
  switch (figure.kind) {
    case "notInIdeal":
      return t({ en: "not in the ideal portfolio", zh: "不在理想组合中" });
    case "reached":
      return t({ en: "reached", zh: "已达到" });
    case "toTarget":
      return t({ en: "now {pct}", zh: "现在 {pct}" }).replace(
        "{pct}",
        figure.weight,
      );
  }
}

function CaseRow({
  entry,
  hasIdeal,
}: {
  entry: CurrentCaseView;
  hasIdeal: boolean;
}) {
  const locale = useLocale();
  const figure =
    entry.decision === "pass" ? null : weightAgainstTarget(entry, hasIdeal);
  return (
    <ListRow
      wrap
      href={getLocalePath(`/cases/${encodeURIComponent(entry.symbol)}`, locale)}
      linkComponent={TabViewLink}
      detail={<CaseLine entry={entry} />}
      value={
        figure === null ? (
          <LabelledFigure
            template={t({
              en: "{figure} since passed",
              zh: "放弃以来 {figure}",
            })}
            figure={signedPct(entry.returnSinceWrittenPct)}
          />
        ) : (
          <WeightFigure figure={figure} />
        )
      }
      valueDetail={
        figure === null ? (
          <MetaLine
            facts={[
              t({ en: "S&P 500 {pct}", zh: "标普 500 {pct}" }).replace(
                "{pct}",
                signedPct(entry.sp500ReturnSinceWrittenPct),
              ),
              entry.weightPct > 0
                ? t({ en: "held: {pct}", zh: "仍持有 {pct}" }).replace(
                    "{pct}",
                    formatPercent(entry.weightPct),
                  )
                : null,
            ]}
          />
        ) : figure.kind === "weight" ? undefined : (
          <WeightDetail figure={figure} />
        )
      }
      trailing={<OutcomeBadge outcome={entry.outcome} />}
    >
      <Heading level={3} look="h3">
        {entry.symbol}
      </Heading>
    </ListRow>
  );
}

/** The current cases of one decision, each a link to its versions. `hasIdeal` is whether the targets come from an ideal portfolio. */
export function CaseList({
  cases,
  hasIdeal,
}: {
  cases: readonly CurrentCaseView[];
  hasIdeal: boolean;
}) {
  return (
    <List>
      {cases.map((entry) => (
        <CaseRow key={entry.id} entry={entry} hasIdeal={hasIdeal} />
      ))}
    </List>
  );
}

/** The newest cash view: its figures, then the judgement that keeps cash. */
export function CashViewCard({ view }: { view: CashViewView }) {
  const locale = useLocale();
  const sp500 = view.sp500ReturnSinceWrittenPct;
  return (
    <Card>
      <div css={stack.item}>
        <StatGroup look="plain">
          <Stat
            label={t({ en: "Cash then", zh: "当时现金" })}
            value={formatPercent(view.cashSharePctAtWriting)}
            detail={
              <MetaLine
                facts={[
                  t({ en: "Written {date}", zh: "{date}写" }).replace(
                    "{date}",
                    displayDate(
                      marketToday(new Date(view.writtenAt)),
                      locale,
                      "day",
                    ),
                  ),
                  t({ en: "check on {date}", zh: "{date}检验" }).replace(
                    "{date}",
                    displayDate(view.checkOn, locale, "dayYear"),
                  ),
                  view.outcome === null ? null : (
                    <OutcomeBadge key="outcome" outcome={view.outcome} />
                  ),
                ]}
              />
            }
          />
          {sp500 === undefined ? null : (
            <Stat
              label={t({ en: "S&P 500 since", zh: "此后标普 500" })}
              value={signedPct(sp500)}
            />
          )}
        </StatGroup>
        <Disclosure
          look="inline"
          summary={t({
            en: "The portfolio manager's reasons",
            zh: "基金经理的理由",
          })}
        >
          <Text>
            <TeamText>{view.view}</TeamText>
          </Text>
        </Disclosure>
      </div>
    </Card>
  );
}
