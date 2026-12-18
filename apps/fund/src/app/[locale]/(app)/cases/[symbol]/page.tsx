import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { CaseVersion } from "#src/fund/ui/case-version.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { formatMoney } from "#src/fund/ui/format-money.ts";
import { formatPercent } from "#src/fund/ui/format-percent.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { loadCaseHistoryPage } from "#src/fund/views/load-cases-page.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: {
  params: Promise<{ locale: string; symbol: string }>;
}): Promise<Metadata> {
  const { locale, symbol } = await props.params;
  validateLocale(locale);
  return { title: decodeURIComponent(symbol).toUpperCase() };
}

function signedPct(pct: number | null): string {
  return pct === null ? "—" : formatPercent(pct, { signed: true });
}

export default async function Page({
  params,
}: {
  params: Promise<{ locale: string; symbol: string }>;
}) {
  const { locale: rawLocale, symbol: rawSymbol } = await params;
  const locale = validateLocale(rawLocale);
  const symbol = decodeURIComponent(rawSymbol);
  await requirePageSession(locale, `/cases/${rawSymbol}`);
  const page = await loadCaseHistoryPage(getFundDb(), symbol, {
    provider: marketProviderFor(devLocalDbDir()),
    now: new Date(),
  });
  if (page === null) notFound();
  const current = page.versions[0];

  const seed = await loadTeamTextSeed(locale, {
    page,
    keys: [
      ...page.versions.flatMap((entry) =>
        entry.mainRisk === undefined ? [] : [keyWords(entry.mainRisk)],
      ),
      ...page.versions.flatMap((entry) => (entry.views ?? []).map(keyWords)),
    ],
  });
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={page.symbol}
        back={{
          href: getLocalePath("/cases", locale),
          label: t({ en: "Cases", zh: "投资论点" }),
        }}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={page.symbol}
          description={
            <MetaLine
              facts={[
                page.name,
                current.latestClose === null
                  ? null
                  : t({
                      en: "Last close {price} on {date}",
                      zh: "{date}收盘价 {price}",
                    })
                      .replace(
                        "{price}",
                        formatMoney(current.latestClose.close),
                      )
                      .replace(
                        "{date}",
                        displayDate(current.latestClose.date, locale, "day"),
                      ),
                t({
                  en: "{pct} since this version, S&P 500 {sp}",
                  zh: "本版以来 {pct}，同期标普 500 {sp}",
                })
                  .replace("{pct}", signedPct(current.returnSinceWrittenPct))
                  .replace(
                    "{sp}",
                    signedPct(current.sp500ReturnSinceWrittenPct),
                  ),
              ]}
            />
          }
        />
        <CaseVersion entry={current} viewTitles={page.viewTitles} />
        {page.versions.length === 1 ? null : (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Earlier versions", zh: "以前的版本" })}
            description={t({
              en: "Every version is kept. Open one to read it.",
              zh: "每一版都会保留。点开可阅读。",
            })}
          >
            <div css={stack.item}>
              {page.versions.slice(1).map((entry) => (
                <CaseVersion
                  key={entry.id}
                  entry={entry}
                  viewTitles={page.viewTitles}
                  folded
                />
              ))}
            </div>
          </Section>
        )}
      </NavigationStack>
    </TeamTextSeed>
  );
}
