import { BinocularsIcon } from "@phosphor-icons/react/dist/ssr/Binoculars";
import { t } from "@tuja/i18n";
import type { PageProps, SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { List } from "@tuja/ui/components/list";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { SignedPercent } from "#src/fund/ui/signed-percent.tsx";
import { stockPagePath } from "#src/fund/ui/stock-page-path.ts";
import { ViewRows } from "#src/fund/ui/view-rows.tsx";
import {
  loadResearch,
  type ResearchPage,
} from "#src/fund/views/load-research.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Research", zh: "研究" }) };
}

/** How many of the stocks that the fund passed on did better than the index since. */
function PassedTally({
  page: { passed, passedAhead },
}: {
  page: ResearchPage;
}) {
  return (
    <Text as="p" look="bodySmall" tone="muted">
      {t({
        en: "{ahead} of {all} beat the S&P 500 since",
        zh: "{all} 只里有 {ahead} 只之后跑赢了标普 500",
      })
        .replace("{all}", String(passed.length))
        .replace("{ahead}", String(passedAhead))}
    </Text>
  );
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
  await requirePageSession(locale, "/research");
  const page = await loadResearch(getFundDb(), {
    provider: marketProviderFor(devLocalDbDir()),
    now: new Date(),
  });
  const { views, toBuy, watched, passed } = page;
  const seed = await loadTeamTextSeed(
    locale,
    views.map((view) => view.title ?? keyWords(view.name)),
  );
  const title = t({ en: "Research", zh: "研究" });
  const nextCheck = t({ en: "Next check {date}", zh: "下次检验 {date}" });
  const sincePassed = t({ en: "since we passed", zh: "放弃以来" });
  const stillHeld = t({ en: "{name} · still held", zh: "{name} · 还持有" });
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack label={title} css={pageColumn.settings}>
        <PageHeader title={title} />
        {views.length + toBuy.length + watched.length + passed.length === 0 ? (
          <EmptyState
            icon={<BinocularsIcon weight="bold" />}
            title={t({ en: "No research yet", zh: "还没有研究" })}
            description={t({
              en: "The manager's views and the stocks it follows will show on this page.",
              zh: "经理的大判断和它关注的股票会显示在这里。",
            })}
          />
        ) : null}
        {views.length === 0 ? null : (
          <Section
            level={2}
            title={t({ en: "The manager's views", zh: "经理的大判断" })}
          >
            <ViewRows views={views} />
          </Section>
        )}
        {toBuy.length === 0 ? null : (
          <Section
            level={2}
            title={t({ en: "To buy, not bought yet", zh: "想买，还没买" })}
          >
            <List form="plain">
              {toBuy.map(({ symbol, name }) => (
                <LinkRow
                  key={symbol}
                  path={stockPagePath(symbol)}
                  detail={name}
                >
                  {symbol}
                </LinkRow>
              ))}
            </List>
          </Section>
        )}
        {watched.length === 0 ? null : (
          <Section level={2} title={t({ en: "Watching", zh: "在关注" })}>
            <List form="plain">
              {watched.map(({ symbol, name, nextCheckBy }) => (
                <LinkRow
                  key={symbol}
                  path={stockPagePath(symbol)}
                  detail={
                    nextCheckBy === null
                      ? name
                      : `${name} · ${nextCheck.replace("{date}", displayDate(nextCheckBy, locale))}`
                  }
                >
                  {symbol}
                </LinkRow>
              ))}
            </List>
          </Section>
        )}
        {passed.length === 0 ? null : (
          <Section level={2} title={t({ en: "Passed", zh: "放弃了" })}>
            <List form="plain">
              {passed.map(({ symbol, name, returnPct, isHeld }) => (
                <LinkRow
                  key={symbol}
                  path={stockPagePath(symbol)}
                  detail={
                    isHeld ? stillHeld.replace("{name}", () => name) : name
                  }
                  value={
                    returnPct === null ? undefined : (
                      <SignedPercent value={returnPct} />
                    )
                  }
                  valueDetail={returnPct === null ? undefined : sincePassed}
                >
                  {symbol}
                </LinkRow>
              ))}
            </List>
            <PassedTally page={page} />
          </Section>
        )}
        <List form="plain">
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
              en: "What the daily screen looks for",
              zh: "经理每天怎么筛选股票",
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
