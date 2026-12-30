import { BinocularsIcon } from "@phosphor-icons/react/dist/ssr/Binoculars";
import { t } from "@tuja/i18n";
import type { PageProps, SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { List } from "@tuja/ui/components/list";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { openPage } from "#src/auth/open-page.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { MarketViewLink } from "#src/fund/ui/market-view-link.tsx";
import { PassedChart } from "#src/fund/ui/passed-chart.tsx";
import { QuestionsRow } from "#src/fund/ui/question-list.tsx";
import { UnboughtList } from "#src/fund/ui/unbought-list.tsx";
import { ViewBets } from "#src/fund/ui/view-bets.tsx";
import { loadOpenings, PAGE_LEAD } from "#src/fund/views/load-openings.ts";
import { countQuestions } from "#src/fund/views/load-questions-page.ts";
import {
  loadResearch,
  type ResearchPage,
} from "#src/fund/views/load-research.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Research", zh: "研究" }) };
}

/** How the cash view was judged, or the date that it is judged from. */
function CashViewDetail({
  view: { outcome, checkOn },
  locale,
}: {
  view: NonNullable<ResearchPage["cashView"]>;
  locale: SupportedLocale;
}) {
  switch (outcome) {
    case "right":
      return t({ en: "Right", zh: "判断正确" });
    case "wrong":
      return t({ en: "Wrong", zh: "判断错误" });
    case null:
      return t({ en: "Judged from {date}", zh: "{date}起判定" }).replace(
        "{date}",
        displayDate(checkOn, locale, "dayYear"),
      );
  }
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await openPage(locale, "/research");
  const db = getFundDb();
  const [page, questions] = await Promise.all([
    loadResearch(db, {
      provider: marketProviderFor(devLocalDbDir()),
      now: new Date(),
    }),
    countQuestions(db),
  ]);
  const { today, market, views, unbought, passed } = page;
  const { seed, openingOf } = await loadOpenings(locale, {
    opened: unbought.flatMap(({ reason }) => (reason === null ? [] : [reason])),
    shown: [
      (market === null ? views : [market, ...views]).map(
        (view) => view.title ?? keyWords(view.name),
      ),
      unbought.map(({ conclusion }) => conclusion),
    ],
    enough: PAGE_LEAD,
  });
  const title = t({ en: "Research", zh: "研究" });
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack label={title} css={pageColumn.settings}>
        <PageHeader title={title} />
        {market === null &&
        views.length + unbought.length + passed.length === 0 ? (
          <EmptyState
            icon={<BinocularsIcon weight="bold" />}
            title={t({ en: "No research yet", zh: "还没有研究" })}
            description={t({
              en: "The manager's views and the stocks it follows will show on this page.",
              zh: "经理的大判断和它关注的股票会显示在这里。",
            })}
          />
        ) : null}
        {market === null ? null : <MarketViewLink view={market} />}
        {views.length === 0 ? null : market === null ? (
          <ViewBets views={views} />
        ) : (
          <Section
            level={2}
            look="heading"
            title={t({ en: "The other views", zh: "其他大判断" })}
          >
            <ViewBets views={views} />
          </Section>
        )}
        {unbought.length === 0 ? null : (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Not bought yet", zh: "还没买" })}
          >
            <UnboughtList
              stocks={unbought.map(({ reason, ...stock }) => ({
                ...stock,
                opening: reason === null ? null : openingOf(reason),
              }))}
              today={today}
            />
          </Section>
        )}
        {passed.length === 0 ? null : <PassedChart passed={passed} />}
        <List form="plain">
          <QuestionsRow counts={questions} path="/research/questions" />
          {page.cashView === null ? null : (
            <LinkRow
              path="/research/cash"
              detail={<CashViewDetail view={page.cashView} locale={locale} />}
            >
              {t({ en: "Why the fund keeps cash", zh: "为什么留现金" })}
            </LinkRow>
          )}
          <LinkRow
            path="/research/screen"
            detail={t({
              en: "What the manager screens stocks for",
              zh: "经理怎么筛选股票",
            })}
          >
            {t({ en: "Screen conditions", zh: "筛选条件" })}
          </LinkRow>
          {page.droppedViews === 0 ? null : (
            <LinkRow
              path="/research/dropped"
              detail={(page.droppedViews === 1
                ? t({ en: "1 view", zh: "1 条" })
                : t({ en: "{n} views", zh: "{n} 条" })
              ).replace("{n}", String(page.droppedViews))}
            >
              {t({ en: "Views dropped", zh: "放弃过的判断" })}
            </LinkRow>
          )}
        </List>
      </NavigationStack>
    </TeamTextSeed>
  );
}
