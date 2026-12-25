import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { openPage } from "#src/auth/open-page.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { QuestionList } from "#src/fund/ui/question-list.tsx";
import {
  loadQuestionsPage,
  questionTexts,
} from "#src/fund/views/load-questions-page.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Open questions", zh: "待查问题" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await openPage(locale, "/research/questions");
  const questions = await loadQuestionsPage(getFundDb());
  const seed = await loadTeamTextSeed(locale, questionTexts(questions));
  const title = t({ en: "Open questions", zh: "待查问题" });
  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={title} css={pageColumn.settings}>
        <PageHeader
          title={title}
          description={t({
            en: "What the manager must still settle before it is sure of a stock or a view.",
            zh: "经理对一只股票或一个大判断下结论前，还要弄清的事。",
          })}
        />
        <QuestionList questions={questions} hasSubject />
      </PageStack>
    </TeamTextSeed>
  );
}
