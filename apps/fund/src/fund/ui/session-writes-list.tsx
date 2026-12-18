"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import type { ReactNode } from "react";
import type { SessionWrites } from "../views/load-session-writes.ts";
import { displayDate } from "./display-date.ts";
import { viewPagePath } from "./view-list.tsx";
import { ViewTitle } from "./view-title.tsx";

interface Row {
  key: string;
  title: ReactNode;
  facts: (string | null)[];
  /** The page that shows it; null when no page does. */
  path: string | null;
}

/** The views, cases, cash views and screen conditions that a team session wrote, each a link to the page that shows it. */
export function SessionWritesList({ writes }: { writes: SessionWrites }) {
  const locale = useLocale();
  const versionText = t({ en: "Version {n}", zh: "第 {n} 版" });
  const version = (n: number) => versionText.replace("{n}", String(n));
  const viewText = t({ en: "View", zh: "结构性判断" });
  const droppedText = t({ en: "Dropped", zh: "已放弃" });
  const caseText = t({ en: "Case", zh: "投资论点" });
  const decisionText = {
    own: t({ en: "Own", zh: "持有" }),
    watch: t({ en: "Watch", zh: "关注" }),
    pass: t({ en: "Passed", zh: "放弃" }),
  };
  const cashViewTitle = t({
    en: "Why the fund holds cash",
    zh: "为什么持有现金",
  });
  const cashViewText = t({ en: "Cash view", zh: "现金判断" });
  const judgedFrom = t({ en: "Judged from {date}", zh: "{date}起判定" });
  const screenTitle = t({
    en: "Set the screen's conditions",
    zh: "设定了筛选条件",
  });
  const replacedText = t({ en: "Since replaced", zh: "已被新版取代" });

  const rows: Row[] = [
    ...writes.views.map((view) => ({
      key: `view:${view.name}`,
      title: <ViewTitle name={view.name} title={view.title} />,
      facts: [
        viewText,
        version(view.version),
        view.status === "dropped" ? droppedText : null,
      ],
      path: viewPagePath(view.name),
    })),
    ...writes.cases.map((entry) => ({
      key: `case:${entry.symbol}`,
      title: `${entry.symbol} · ${entry.name}`,
      facts: [caseText, version(entry.version), decisionText[entry.decision]],
      path: `/cases/${encodeURIComponent(entry.symbol)}`,
    })),
    ...writes.cashViews.map((view) => ({
      key: `cash:${view.id}`,
      title: cashViewTitle,
      facts: [
        cashViewText,
        judgedFrom.replace(
          "{date}",
          displayDate(view.checkOn, locale, "dayYear"),
        ),
      ],
      path: view.newest ? "/cases" : null,
    })),
    ...(writes.screenCriteria.length === 0
      ? []
      : [
          {
            key: "screen",
            title: screenTitle,
            facts: [
              writes.screenCriteria.some((version) => version.newest)
                ? null
                : replacedText,
            ],
            path: "/thesis#screen",
          },
        ]),
  ];

  return (
    <List>
      {rows.map(({ key, title, facts, path }) => {
        const detail = facts.some((fact) => fact !== null) ? (
          <MetaLine facts={facts} />
        ) : undefined;
        return path === null ? (
          <ListRow key={key} wrap detail={detail}>
            {title}
          </ListRow>
        ) : (
          <ListRow
            key={key}
            wrap
            href={getLocalePath(path, locale)}
            linkComponent={TabViewLink}
            detail={detail}
          >
            {title}
          </ListRow>
        );
      })}
    </List>
  );
}
