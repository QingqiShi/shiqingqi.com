import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Stat, StatGroup } from "@tuja/ui/components/stat";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { draftRow } from "#src/fund/drafts/draft-row.ts";
import { openPage, type DraftSearch } from "#src/fund/drafts/open-page.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { formatPercent } from "#src/fund/ui/format-percent.ts";
import { OutcomeBadge } from "#src/fund/ui/scenario-stats.tsx";
import { LabelledProse, TeamProse } from "#src/fund/ui/team-prose.tsx";
import { WrittenText } from "#src/fund/ui/written-text.tsx";
import { loadNewestCashView } from "#src/fund/views/load-research.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Why the fund keeps cash", zh: "为什么留现金" }) };
}

export default async function Page({
  params,
  searchParams,
}: PageProps & { searchParams: Promise<DraftSearch> }) {
  const locale = validateLocale((await params).locale);
  const draft = await openPage(locale, "/research/cash", searchParams);
  const view = await loadNewestCashView(getFundDb(), {
    provider: marketProviderFor(devLocalDbDir()),
    now: new Date(),
    draft: draftRow(draft, "cashView"),
  });
  if (view === null) notFound();
  const seed = await loadTeamTextSeed(locale, view);
  const title = t({ en: "Why the fund keeps cash", zh: "为什么留现金" });
  const sp500 = view.sp500ReturnSinceWrittenPct;
  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={title} css={pageColumn.settings}>
        <PageHeader
          title={title}
          description={
            <WrittenText writtenAt={view.writtenAt} confidence={null} />
          }
          actions={<OutcomeBadge outcome={view.outcome} />}
        />
        <StatGroup look="plain" columns="content">
          <Stat
            label={t({ en: "Cash then", zh: "当时现金" })}
            value={formatPercent(view.cashSharePctAtWriting)}
          />
          {sp500 == null ? null : (
            <Stat
              label={t({ en: "S&P 500 since", zh: "此后标普 500" })}
              value={formatPercent(sp500, { signed: true })}
            />
          )}
          <Stat
            label={t({ en: "Judged from", zh: "判定日" })}
            value={displayDate(view.checkOn, locale)}
          />
        </StatGroup>
        <TeamProse>{view.view}</TeamProse>
        {view.outcome?.note == null ? null : (
          <LabelledProse
            title={t({ en: "What showed the outcome", zh: "结果的依据" })}
          >
            {view.outcome.note}
          </LabelledProse>
        )}
      </PageStack>
    </TeamTextSeed>
  );
}
