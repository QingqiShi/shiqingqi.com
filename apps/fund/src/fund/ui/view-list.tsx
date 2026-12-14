"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Heading } from "@tuja/ui/components/heading";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import type { ViewView } from "../views/load-views-page.ts";
import { marketToday } from "../views/market-today.ts";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";
import { LabelledFigure } from "./labelled-figure.tsx";
import { OutcomeBadge } from "./scenario-stats.tsx";
import { ViewTitle } from "./view-title.tsx";

/** The page of one view. */
export function viewPagePath(name: string): string {
  return `/thesis/views/${encodeURIComponent(name)}`;
}

function ViewRow({ view }: { view: ViewView }) {
  const locale = useLocale();
  const held = view.status === "held";
  return (
    <ListRow
      wrap
      href={getLocalePath(viewPagePath(view.name), locale)}
      linkComponent={TabViewLink}
      detail={
        <MetaLine
          facts={
            held
              ? [
                  t({ en: "{pct} confident", zh: "把握 {pct}" }).replace(
                    "{pct}",
                    formatPercent(view.confidence * 100, { digits: 0 }),
                  ),
                  t({ en: "Judged from {date}", zh: "{date}起判定" }).replace(
                    "{date}",
                    displayDate(view.checkOn, locale, "dayYear"),
                  ),
                ]
              : [
                  t({ en: "Dropped {date}", zh: "{date}放弃" }).replace(
                    "{date}",
                    displayDate(
                      marketToday(new Date(view.writtenAt)),
                      locale,
                      "dayYear",
                    ),
                  ),
                ]
          }
        />
      }
      extra={
        !held || view.cases.length === 0
          ? undefined
          : t({
              en: "Cases on it: {symbols}",
              zh: "依据它的股票：{symbols}",
            }).replace("{symbols}", view.cases.join(", "))
      }
      value={
        view.targetPct !== null ? (
          <LabelledFigure
            template={t({ en: "{figure} target", zh: "目标 {figure}" })}
            figure={formatPercent(view.targetPct)}
          />
        ) : view.notInIdeal ? (
          <Text as="span" look="bodySmall" tone="muted">
            {t({ en: "not in the ideal portfolio", zh: "不在理想组合中" })}
          </Text>
        ) : undefined
      }
      trailing={<OutcomeBadge outcome={view.outcome} />}
    >
      <Heading level={3} look="h4">
        <ViewTitle name={view.name} title={view.title} />
      </Heading>
    </ListRow>
  );
}

/** Views as rows, each a link to its page: its title, how sure the portfolio manager is, the cases that rest on it, and the weight that the latest ideal portfolio rests on it. */
export function ViewList({ views }: { views: readonly ViewView[] }) {
  return (
    <List>
      {views.map((view) => (
        <ViewRow key={view.id} view={view} />
      ))}
    </List>
  );
}
