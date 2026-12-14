"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Section } from "@tuja/ui/components/section";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type { CaseView } from "../views/load-cases-page.ts";
import { marketToday } from "../views/market-today.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { keyWords } from "./key-words.ts";
import { LabelledText } from "./labelled-text.tsx";
import {
  EdgeKindText,
  OutcomeBadge,
  ProofTitle,
  ScenarioStats,
} from "./scenario-stats.tsx";
import { viewPagePath } from "./view-list.tsx";
import { ViewTitle } from "./view-title.tsx";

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

function WrongIfRow({ item }: { item: CaseView["wrongIf"][number] }) {
  const locale = useLocale();
  return (
    <ListRow
      wrap
      detail={
        item.checkBy === null
          ? undefined
          : t({ en: "Check by {date}", zh: "{date}前检验" }).replace(
              "{date}",
              displayDate(item.checkBy, locale, "dayYear"),
            )
      }
    >
      <TeamText>{item.condition}</TeamText>
    </ListRow>
  );
}

/** One version of a stock's case, in full, its figures first. Its scenarios are yearly returns from the price it was written at. */
export function CaseVersion({
  entry,
  viewTitles,
  folded = false,
}: {
  entry: CaseView;
  viewTitles: Readonly<Record<string, string>>;
  /** Shows only the version's number, decision and date, and the rest on a press: for a version that a later one replaced. */
  folded?: boolean;
}) {
  const locale = useLocale();
  const restsOn = t({ en: "Rests on the view", zh: "依据的结构性判断" });
  const passed = entry.decision === "pass";
  const passReason =
    entry.passReason === null ? null : (
      <LabelledText title={t({ en: "Why the fund passed", zh: "为什么放弃" })}>
        <TeamText>{entry.passReason}</TeamText>
      </LabelledText>
    );
  const title = (
    <MetaLine
      facts={[
        t({ en: "Version {n}", zh: "第 {n} 版" }).replace(
          "{n}",
          String(entry.version),
        ),
        <DecisionText key="decision" decision={entry.decision} />,
      ]}
    />
  );
  const description = (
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
          .replace("{closeDate}", displayDate(entry.priceDate, locale, "day"))
          .replace("{price}", formatMoney(entry.priceAtWriting)),
        entry.outcome === null ? null : (
          <OutcomeBadge key="outcome" outcome={entry.outcome} />
        ),
      ]}
    />
  );
  const body = (
    <div css={stack.group}>
      <ScenarioStats
        scenarios={entry.scenarios}
        confidence={entry.confidence}
        withTargets
      />
      {passReason}
      <LabelledText title={t({ en: "The market believes", zh: "市场认为" })}>
        <TeamText>{entry.marketBelieves}</TeamText>
      </LabelledText>
      {entry.whyWrong === null ? null : passed ? (
        <LabelledText
          title={t({
            en: "The portfolio manager's take",
            zh: "基金经理怎么看",
          })}
        >
          <TeamText>{entry.whyWrong}</TeamText>
        </LabelledText>
      ) : (
        <LabelledText
          title={t({ en: "Why the market is wrong", zh: "市场错在哪里" })}
          description={
            entry.edgeKind === null ? undefined : (
              <EdgeKindText edgeKind={entry.edgeKind} />
            )
          }
        >
          <TeamText>{entry.whyWrong}</TeamText>
        </LabelledText>
      )}
      {entry.views.length === 0 ? null : (
        <List>
          {entry.views.map((view) => (
            <ListRow
              key={view}
              wrap
              href={getLocalePath(viewPagePath(view), locale)}
              linkComponent={TabViewLink}
              detail={<ViewTitle name={view} title={viewTitles[view]} />}
            >
              {restsOn}
            </ListRow>
          ))}
        </List>
      )}
      <LabelledText title={<ProofTitle proofBy={entry.proofBy} />}>
        <TeamText>{entry.proof}</TeamText>
      </LabelledText>
      {entry.wrongIf.length === 0 ? null : (
        <Section title={t({ en: "Wrong if", zh: "看错的信号" })}>
          <List>
            {entry.wrongIf.map((item) => (
              <WrongIfRow key={item.condition} item={item} />
            ))}
          </List>
        </Section>
      )}
      <LabelledText title={t({ en: "Main risk", zh: "主要风险" })}>
        <TeamText>{keyWords(entry.mainRisk)}</TeamText>
      </LabelledText>
      {entry.bearCase === null ? null : (
        <LabelledText title={t({ en: "The case against", zh: "反方观点" })}>
          <TeamText>{entry.bearCase}</TeamText>
        </LabelledText>
      )}
      {entry.bearAnswer === null ? null : (
        <LabelledText title={t({ en: "The answer to it", zh: "对反方的回应" })}>
          <TeamText>{entry.bearAnswer}</TeamText>
        </LabelledText>
      )}
      {entry.outcome?.note == null ? null : (
        <LabelledText
          title={t({ en: "What showed the outcome", zh: "结果的依据" })}
        >
          <TeamText>{entry.outcome.note}</TeamText>
        </LabelledText>
      )}
    </div>
  );
  return folded ? (
    <Disclosure look="card" summary={title}>
      <div css={stack.group}>
        <Text look="bodySmall" tone="muted">
          {description}
        </Text>
        {body}
      </div>
    </Disclosure>
  ) : (
    <Section level={2} look="heading" title={title} description={description}>
      {body}
    </Section>
  );
}
