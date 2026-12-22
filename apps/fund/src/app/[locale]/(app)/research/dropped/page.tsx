import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { ViewRows } from "#src/fund/ui/view-rows.tsx";
import { loadViewRows } from "#src/fund/views/load-research.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Views dropped", zh: "放弃过的判断" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/research/dropped");
  const { dropped: views } = await loadViewRows(getFundDb());
  const seed = await loadTeamTextSeed(
    locale,
    views.map((view) => view.title ?? keyWords(view.name)),
  );
  const title = t({ en: "Views dropped", zh: "放弃过的判断" });
  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={title} css={pageColumn.settings}>
        <PageHeader title={title} />
        {views.length === 0 ? (
          <Text as="p" tone="muted">
            {t({
              en: "The manager has not dropped a view.",
              zh: "经理还没有放弃过判断。",
            })}
          </Text>
        ) : (
          <ViewRows views={views} />
        )}
      </PageStack>
    </TeamTextSeed>
  );
}
