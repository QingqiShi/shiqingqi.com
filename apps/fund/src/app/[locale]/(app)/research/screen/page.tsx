import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { draftRow } from "#src/fund/drafts/draft-row.ts";
import { openPage, type DraftSearch } from "#src/fund/drafts/open-page.ts";
import { ScreenCriteriaView } from "#src/fund/ui/screen-criteria-view.tsx";
import {
  loadScreenCriteria,
  screenCriteriaRecord,
} from "#src/fund/views/load-screen-criteria.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Screen conditions", zh: "筛选条件" }) };
}

export default async function Page({
  params,
  searchParams,
}: PageProps & { searchParams: Promise<DraftSearch> }) {
  const locale = validateLocale((await params).locale);
  const draft = draftRow(
    await openPage(locale, "/research/screen", searchParams),
    "screen",
  );
  const saved = await loadScreenCriteria(getFundDb());
  const versions =
    draft === null ? saved : [screenCriteriaRecord(draft), ...saved];
  const seed = await loadTeamTextSeed(
    locale,
    versions.map((version) => version.reason),
  );
  const title = t({ en: "Screen conditions", zh: "筛选条件" });
  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={title} css={pageColumn.settings}>
        <PageHeader title={title} />
        <ScreenCriteriaView versions={versions} />
      </PageStack>
    </TeamTextSeed>
  );
}
