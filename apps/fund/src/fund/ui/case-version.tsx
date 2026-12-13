"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Section } from "@tuja/ui/components/section";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { TeamText } from "#src/translation/team-text.tsx";
import type { CaseView } from "../views/load-cases-page.ts";
import { marketToday } from "../views/market-today.ts";
import { EdgeKindText, OutcomeBadge } from "./case-facts-line.tsx";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { formatPercent } from "./format-percent.ts";

function DecisionText({ decision }: { decision: CaseView["decision"] }) {
  switch (decision) {
    case "own":
      return t({ en: "Own", zh: "持有" });
    case "watch":
      return t({ en: "Watch", zh: "关注" });
    case "pass":
      return t({ en: "Passed", zh: "放弃" });
  }
}

function ScenarioRow({
  name,
  scenario,
}: {
  name: string;
  scenario: CaseView["scenarios"]["base"];
}) {
  const locale = useLocale();
  return (
    <ListRow
      wrap
      detail={t({ en: "by {date}", zh: "{date}前" }).replace(
        "{date}",
        displayDate(scenario.by, locale, "dayYear"),
      )}
      value={formatMoney(scenario.price)}
      valueDetail={
        scenario.annualisedReturnPct === null
          ? undefined
          : t({ en: "{pct} a year", zh: "年化 {pct}" }).replace(
              "{pct}",
              formatPercent(scenario.annualisedReturnPct, { signed: true }),
            )
      }
    >
      {name}
    </ListRow>
  );
}

function WrongIfRow({ item }: { item: CaseView["wrongIf"][number] }) {
  const locale = useLocale();
  return (
    <ListRow
      wrap
      detail={<TeamText>{item.condition}</TeamText>}
      extra={
        item.checkBy === null
          ? undefined
          : t({ en: "Check by {date}", zh: "{date}前检验" }).replace(
              "{date}",
              displayDate(item.checkBy, locale, "dayYear"),
            )
      }
    >
      {t({ en: "Wrong if", zh: "看错的信号" })}
    </ListRow>
  );
}

/** One version of a stock's case, in full. Its scenarios are yearly returns from the price it was written at. */
export function CaseVersion({ entry }: { entry: CaseView }) {
  const locale = useLocale();
  const restsOn = t({ en: "Rests on the view", zh: "依据的结构性判断" });
  return (
    <Section
      level={2}
      look="heading"
      title={
        <MetaLine
          facts={[
            t({ en: "Version {n}", zh: "第 {n} 版" }).replace(
              "{n}",
              String(entry.version),
            ),
            <DecisionText key="decision" decision={entry.decision} />,
          ]}
        />
      }
      description={
        <MetaLine
          facts={[
            t({
              en: "Written {date}, at the {closeDate} close of {price}",
              zh: "{date}写，按{closeDate}收盘价 {price}",
            })
              .replace(
                "{date}",
                displayDate(
                  marketToday(new Date(entry.writtenAt)),
                  locale,
                  "dayYear",
                ),
              )
              .replace(
                "{closeDate}",
                displayDate(entry.priceDate, locale, "day"),
              )
              .replace("{price}", formatMoney(entry.priceAtWriting)),
            entry.outcome === null ? null : (
              <OutcomeBadge key="outcome" outcome={entry.outcome} />
            ),
          ]}
        />
      }
    >
      <List>
        <ListRow wrap detail={<TeamText>{entry.marketBelieves}</TeamText>}>
          {t({ en: "The market believes", zh: "市场认为" })}
        </ListRow>
        <ListRow
          wrap
          detail={<TeamText>{entry.whyWrong}</TeamText>}
          extra={<EdgeKindText edgeKind={entry.edgeKind} />}
        >
          {t({ en: "Why the market is wrong", zh: "市场错在哪里" })}
        </ListRow>
        {entry.views.map((view) => (
          <ListRow
            key={view}
            wrap
            href={getLocalePath("/thesis", locale)}
            linkComponent={TabViewLink}
            detail={view}
          >
            {restsOn}
          </ListRow>
        ))}
        <ListRow wrap detail={<TeamText>{entry.proof}</TeamText>}>
          {t({
            en: "What will show it, by {date}",
            zh: "{date}前用什么证明",
          }).replace("{date}", displayDate(entry.proofBy, locale, "dayYear"))}
        </ListRow>
        {entry.wrongIf.map((item) => (
          <WrongIfRow key={item.condition} item={item} />
        ))}
        {entry.passReason === null ? null : (
          <ListRow wrap detail={<TeamText>{entry.passReason}</TeamText>}>
            {t({ en: "Why the fund passed", zh: "为什么放弃" })}
          </ListRow>
        )}
        {entry.bearCase === null ? null : (
          <ListRow wrap detail={<TeamText>{entry.bearCase}</TeamText>}>
            {t({ en: "The case against", zh: "反方观点" })}
          </ListRow>
        )}
        {entry.bearAnswer === null ? null : (
          <ListRow wrap detail={<TeamText>{entry.bearAnswer}</TeamText>}>
            {t({ en: "The answer to it", zh: "对反方的回应" })}
          </ListRow>
        )}
        {entry.outcome?.note == null ? null : (
          <ListRow wrap detail={<TeamText>{entry.outcome.note}</TeamText>}>
            {t({ en: "What showed the outcome", zh: "结果的依据" })}
          </ListRow>
        )}
        <ListRow wrap detail={entry.mainRisk}>
          {t({ en: "Main risk", zh: "主要风险" })}
        </ListRow>
        <ListRow
          wrap
          value={formatPercent(entry.confidence * 100, { digits: 0 })}
        >
          {t({
            en: "Chance of the base case or better",
            zh: "达到基准情形的把握",
          })}
        </ListRow>
      </List>
      <List>
        <ScenarioRow
          name={t({ en: "Downside", zh: "悲观" })}
          scenario={entry.scenarios.downside}
        />
        <ScenarioRow
          name={t({ en: "Base", zh: "基准" })}
          scenario={entry.scenarios.base}
        />
        <ScenarioRow
          name={t({ en: "Upside", zh: "乐观" })}
          scenario={entry.scenarios.upside}
        />
      </List>
    </Section>
  );
}
