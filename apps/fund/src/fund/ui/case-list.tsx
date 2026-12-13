"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Card } from "@tuja/ui/components/card";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import { show } from "@tuja/ui/primitives/show.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type {
  CashViewView,
  CurrentCaseView,
} from "../views/load-cases-page.ts";
import { marketToday } from "../views/market-today.ts";
import {
  CaseFactsLine,
  OutcomeBadge,
  ScenarioLine,
} from "./case-facts-line.tsx";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";

function signedPct(pct: number | null): string {
  return pct === null ? "—" : formatPercent(pct, { signed: true });
}

function PassedLine({ entry }: { entry: CurrentCaseView }) {
  const locale = useLocale();
  return (
    <MetaLine
      facts={[
        t({
          en: "Passed {date}, at the {closeDate} close of {price}",
          zh: "{date}放弃，按{closeDate}收盘价 {price}",
        })
          .replace(
            "{date}",
            displayDate(marketToday(new Date(entry.writtenAt)), locale, "day"),
          )
          .replace("{closeDate}", displayDate(entry.priceDate, locale, "day"))
          .replace("{price}", formatMoney(entry.priceAtWriting)),
        t({ en: "S&P 500 since {pct}", zh: "同期标普 500 {pct}" }).replace(
          "{pct}",
          signedPct(entry.sp500ReturnSinceWrittenPct),
        ),
      ]}
    />
  );
}

/** A figure with its muted label, both on one line: `template` holds `{figure}`. */
function LabelledFigure({
  template,
  figure,
}: {
  template: string;
  figure: string;
}) {
  const [before = "", after = ""] = template.split("{figure}");
  return (
    <>
      <Text as="span" look="bodySmall" tone="muted" measure="none">
        {before}
      </Text>
      {figure}
      <Text as="span" look="bodySmall" tone="muted" measure="none">
        {after}
      </Text>
    </>
  );
}

function CaseRow({ entry }: { entry: CurrentCaseView }) {
  const locale = useLocale();
  const passed = entry.decision === "pass";
  return (
    <ListRow
      wrap
      href={getLocalePath(`/cases/${encodeURIComponent(entry.symbol)}`, locale)}
      linkComponent={TabViewLink}
      detail={<CaseFactsLine entry={entry} />}
      value={
        <LabelledFigure
          template={
            passed
              ? t({ en: "{figure} since passed", zh: "放弃以来 {figure}" })
              : t({ en: "{figure} of the fund", zh: "仓位 {figure}" })
          }
          figure={
            passed
              ? signedPct(entry.returnSinceWrittenPct)
              : formatPercent(entry.weightPct)
          }
        />
      }
      valueDetail={
        passed && entry.weightPct > 0
          ? t({
              en: "Held: {pct} of the fund",
              zh: "仍持有，仓位 {pct}",
            }).replace("{pct}", formatPercent(entry.weightPct))
          : undefined
      }
      trailing={<OutcomeBadge outcome={entry.outcome} />}
      extra={[
        <Text key="believes" as="span" look="bodySmall" measure="none">
          <TeamText>{entry.marketBelieves}</TeamText>
        </Text>,
        <Text
          key="wrong"
          as="span"
          look="bodySmall"
          measure="none"
          css={show.wide}
        >
          <TeamText>{entry.whyWrong}</TeamText>
        </Text>,
        <Text
          key="proof"
          as="span"
          look="bodySmall"
          measure="none"
          css={show.wide}
        >
          <TeamText>{entry.proof}</TeamText>
        </Text>,
        <ScenarioLine key="scenarios" scenarios={entry.scenarios} />,
        passed ? <PassedLine key="passed" entry={entry} /> : null,
      ]}
      below={
        <div css={show.narrow}>
          <Disclosure
            look="inline"
            summary={t({
              en: "Why the market is wrong",
              zh: "市场错在哪里",
            })}
          >
            <div css={stack.item}>
              <Text look="bodySmall" measure="none">
                <TeamText>{entry.whyWrong}</TeamText>
              </Text>
              <Text look="bodySmall" measure="none">
                <TeamText>{entry.proof}</TeamText>
              </Text>
            </div>
          </Disclosure>
        </div>
      }
    >
      {entry.symbol}
    </ListRow>
  );
}

/** The current cases of one decision, each a link to its versions. */
export function CaseList({ cases }: { cases: readonly CurrentCaseView[] }) {
  return (
    <List>
      {cases.map((entry) => (
        <CaseRow key={entry.id} entry={entry} />
      ))}
    </List>
  );
}

/** The newest cash view: the judgement that keeps cash, and when it will be checked. */
export function CashViewCard({ view }: { view: CashViewView }) {
  const locale = useLocale();
  return (
    <Card>
      <div css={stack.item}>
        <Text look="body">
          <TeamText>{view.view}</TeamText>
        </Text>
        <Text as="div" look="bodySmall" tone="muted" measure="none">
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
              t({ en: "cash then {pct}", zh: "当时现金 {pct}" }).replace(
                "{pct}",
                formatPercent(view.cashSharePctAtWriting),
              ),
              t({ en: "check on {date}", zh: "{date}检验" }).replace(
                "{date}",
                displayDate(view.checkOn, locale, "dayYear"),
              ),
              view.sp500ReturnSinceWrittenPct === undefined
                ? null
                : t({
                    en: "S&P 500 since {pct}",
                    zh: "此后标普 500 {pct}",
                  }).replace(
                    "{pct}",
                    signedPct(view.sp500ReturnSinceWrittenPct),
                  ),
              view.outcome === null ? null : (
                <OutcomeBadge key="outcome" outcome={view.outcome} />
              ),
            ]}
          />
        </Text>
      </div>
    </Card>
  );
}
