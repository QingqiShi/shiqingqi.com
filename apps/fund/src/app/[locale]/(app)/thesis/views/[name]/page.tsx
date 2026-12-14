import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { formatPercent } from "#src/fund/ui/format-percent.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { OutcomeBadge } from "#src/fund/ui/scenario-stats.tsx";
import { ViewDetail } from "#src/fund/ui/view-detail.tsx";
import { ViewTitle } from "#src/fund/ui/view-title.tsx";
import { loadViewsPage } from "#src/fund/views/load-views-page.ts";
import { marketToday } from "#src/fund/views/market-today.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "View", zh: "结构性判断" }) };
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; name: string }>;
}) {
  const { locale: rawLocale, name: rawName } = await params;
  const locale = validateLocale(rawLocale);
  const name = decodeURIComponent(rawName);
  await requirePageSession(locale, `/thesis/views/${rawName}`);
  const views = await loadViewsPage(getFundDb());
  const view = [...views.held, ...views.dropped].find(
    (candidate) => candidate.name === name,
  );
  if (view === undefined) notFound();

  const seed = await loadTeamTextSeed(locale, {
    view,
    key: keyWords(view.name),
  });
  const marketView = t({ en: "Market view", zh: "市场观点" });
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={marketView}
        back={{ href: getLocalePath("/thesis", locale), label: marketView }}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={<ViewTitle name={view.name} title={view.title} />}
          description={
            <MetaLine
              facts={[
                view.status === "held"
                  ? t({ en: "{pct} confident", zh: "把握 {pct}" }).replace(
                      "{pct}",
                      formatPercent(view.confidence * 100, { digits: 0 }),
                    )
                  : t({ en: "Dropped", zh: "已放弃" }),
                view.targetPct !== null
                  ? t({
                      en: "{pct} of the ideal portfolio rests on it",
                      zh: "理想组合中 {pct} 的仓位依据它",
                    }).replace("{pct}", formatPercent(view.targetPct))
                  : view.notInIdeal
                    ? t({
                        en: "not in the ideal portfolio",
                        zh: "不在理想组合中",
                      })
                    : null,
                t({ en: "Written {date}", zh: "{date}写" }).replace(
                  "{date}",
                  displayDate(
                    marketToday(new Date(view.writtenAt)),
                    locale,
                    "dayYear",
                  ),
                ),
                t({ en: "Version {n}", zh: "第 {n} 版" }).replace(
                  "{n}",
                  String(view.version),
                ),
                view.outcome === null ? null : (
                  <OutcomeBadge key="outcome" outcome={view.outcome} />
                ),
              ]}
            />
          }
        />
        <ViewDetail view={view} ideal={views.ideal} />
      </NavigationStack>
    </TeamTextSeed>
  );
}
