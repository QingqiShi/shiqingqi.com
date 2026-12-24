"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type { CaseRecord } from "../decisions/case-record.ts";
import type { ExpectedReturn } from "../decisions/expected-return.ts";
import { marketToday } from "../views/market-today.ts";
import { CaseAgainst, CaseReason, SignalGroups } from "./case-reason.tsx";
import { caseSignals } from "./case-signals.ts";
import { displayDate } from "./display-date.ts";
import { formatMoney } from "./format-money.ts";
import { LinkRow } from "./link-row.tsx";
import { OutcomeBadge, ScenarioStats } from "./scenario-stats.tsx";
import { viewPagePath } from "./view-page-path.ts";
import { ViewTitle } from "./view-title.tsx";

function DecisionText({ decision }: { decision: CaseRecord["decision"] }) {
  switch (decision) {
    case "own":
      return t({ en: "Own", zh: "持有" });
    case "watch":
      return t({ en: "Watch", zh: "关注" });
    case "pass":
      return t({ en: "Passed", zh: "放弃" });
  }
}

/** One version of a stock's case, its figures first. */
export function CaseVersion({
  entry,
  expected,
  viewTitles,
  isOpen,
}: {
  entry: CaseRecord;
  expected: ExpectedReturn | null;
  viewTitles: Readonly<Record<string, string>>;
  /** Whether it starts open. A press shows or hides everything but its number and its decision. */
  isOpen: boolean;
}) {
  const locale = useLocale();
  const restsOn = t({ en: "Rests on the view", zh: "依据的大判断" });
  const views = entry.views ?? [];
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
        entry.outcome === null || entry.outcome === undefined ? null : (
          <OutcomeBadge key="outcome" outcome={entry.outcome} />
        ),
      ]}
    />
  );
  const body = (
    <div css={stack.group}>
      {entry.conclusion === null ? null : (
        <Text as="p">
          <TeamText>{entry.conclusion}</TeamText>
        </Text>
      )}
      <ScenarioStats
        scenarios={entry.scenarios}
        confidence={entry.confidence}
        expected={expected}
      />
      <CaseReason entry={entry} />
      <SignalGroups groups={caseSignals(entry)} />
      {views.length === 0 ? null : (
        <List form="plain">
          {views.map((view) => (
            <LinkRow
              key={view}
              path={viewPagePath(view)}
              detail={<ViewTitle name={view} title={viewTitles[view]} />}
            >
              {restsOn}
            </LinkRow>
          ))}
        </List>
      )}
      {entry.bearCase == null ? null : (
        <CaseAgainst
          compact
          against={entry.bearCase}
          answer={entry.bearAnswer}
        />
      )}
    </div>
  );
  return (
    <Disclosure summary={title} defaultOpen={isOpen}>
      <div css={stack.group}>
        <Text look="bodySmall" tone="muted">
          {description}
        </Text>
        {body}
      </div>
    </Disclosure>
  );
}
