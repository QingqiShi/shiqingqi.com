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
import { OutcomeBadge } from "./scenario-stats.tsx";

function signedPct(pct: number | null): string {
  return pct === null ? "—" : formatPercent(pct, { signed: true });
}

/** The earliest date on which a watched stock's conditions can be checked. */
function nextCheckBy(entry: CurrentCaseView): string | null {
  if (entry.decision !== "watch") return null;
  const dates = (entry.waitingFor ?? []).flatMap((item) =>
    item.checkBy === null ? [] : [item.checkBy],
  );
  return dates.length === 0 ? null : dates.sort()[0];
}

/** The figures of a case in one line: the base case as a yearly return where it has one, then when it was passed, the odds, or the next check. */
function CaseLine({ entry }: { entry: CurrentCaseView }) {
  const locale = useLocale();
  const base = entry.scenarios?.base.annualisedReturnPct ?? null;
  const checkBy = nextCheckBy(entry);
  const confidence = entry.confidence ?? null;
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
          : null,
        confidence === null
          ? null
          : t({ en: "{pct} confident", zh: "把握 {pct}" }).replace(
              "{pct}",
              formatPercent(confidence * 100, { digits: 0 }),
            ),
        checkBy === null
          ? null
          : t({ en: "Next check {date}", zh: "下次检验 {date}" }).replace(
              "{date}",
              displayDate(checkBy, locale, "dayYear"),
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
      <Text as="span" weight="semibold">
        {figure}
      </Text>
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
      detail={<CaseLine entry={entry} />}
      value={
        entry.decision === "watch" && entry.weightPct === 0 ? undefined : (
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
        )
      }
      valueDetail={
        passed ? (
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
        ) : undefined
      }
      trailing={<OutcomeBadge outcome={entry.outcome} />}
    >
      <Heading level={3} look="h3">
        {entry.symbol}
      </Heading>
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
