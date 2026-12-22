import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { ScreenCriteriaView } from "#src/fund/ui/screen-criteria-view.tsx";
import { loadScreenCriteria } from "#src/fund/views/load-screen-criteria.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Screen conditions", zh: "筛选条件" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/research/screen");
  const versions = await loadScreenCriteria(getFundDb());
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
