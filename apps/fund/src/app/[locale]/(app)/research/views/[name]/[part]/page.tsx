import { t } from "@tuja/i18n";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { openPage } from "#src/auth/open-page.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import type { ViewRecord } from "#src/fund/decisions/load-current-views.ts";
import { CaseAgainst, ConditionList } from "#src/fund/ui/case-reason.tsx";
import { viewConditions } from "#src/fund/ui/case-signals.ts";
import { QuestionList } from "#src/fund/ui/question-list.tsx";
import { TeamProse } from "#src/fund/ui/team-prose.tsx";
import { ViewChain } from "#src/fund/ui/view-chain.tsx";
import { viewPagePath } from "#src/fund/ui/view-page-path.ts";
import {
  loadQuestionsPage,
  questionTexts,
} from "#src/fund/views/load-questions-page.ts";
import { loadView } from "#src/fund/views/load-view.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

interface Props {
  params: Promise<{ locale: string; name: string; part: string }>;
}

const PARTS = [
  "claim",
  "chain",
  "signals",
  "counter",
  "market",
  "questions",
] as const;
type Part = (typeof PARTS)[number];

function partOf(raw: string): Part {
  const part = PARTS.find((known) => known === raw);
  if (part === undefined) notFound();
  return part;
}

function partTitles(): Record<Part, string> {
  return {
    claim: t({ en: "The full view", zh: "完整判断" }),
    chain: t({ en: "The reasoning, step by step", zh: "一步步推下来" }),
    signals: t({ en: "What would show it wrong", zh: "什么信号说明错了" }),
    counter: t({ en: "What the other side says", zh: "反方怎么说" }),
    market: t({ en: "What the market thinks", zh: "市场怎么看" }),
    questions: t({ en: "Open questions", zh: "待查问题" }),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, part } = await params;
  validateLocale(locale);
  return { title: partTitles()[partOf(part)] };
}

/** What a part of the view shows, and the texts of the team in it; null when the view has no such part. */
async function contentOf(
  part: Part,
  view: ViewRecord,
): Promise<{ texts: unknown; content: ReactNode } | null> {
  switch (part) {
    case "claim":
      return {
        texts: view.claim,
        content: <TeamProse>{view.claim}</TeamProse>,
      };
    case "chain":
      return {
        texts: [view.chain, view.weakestLink],
        content: (
          <ViewChain chain={view.chain} weakestLink={view.weakestLink} />
        ),
      };
    case "signals":
      return {
        texts: view.signals,
        content: <ConditionList items={viewConditions(view)} />,
      };
    case "counter":
      return view.counterCase === null
        ? null
        : {
            texts: [view.counterCase, view.counterAnswer],
            content: (
              <CaseAgainst
                against={view.counterCase}
                answer={view.counterAnswer}
              />
            ),
          };
    case "market":
      return {
        texts: view.marketBelieves,
        content: <TeamProse>{view.marketBelieves}</TeamProse>,
      };
    case "questions": {
      const questions = await loadQuestionsPage(getFundDb(), {
        view: view.name,
      });
      return questions.open.length + questions.closed.length === 0
        ? null
        : {
            texts: questionTexts(questions),
            content: <QuestionList questions={questions} hasSubject={false} />,
          };
    }
  }
}

export default async function Page({ params }: Props) {
  const { locale: rawLocale, name: rawName, part: rawPart } = await params;
  const locale = validateLocale(rawLocale);
  const name = decodeURIComponent(rawName);
  const part = partOf(rawPart);
  await openPage(locale, `${viewPagePath(name)}/${part}`);
  const view = await loadView(getFundDb(), name);
  if (view === null) notFound();
  const shown = await contentOf(part, view);
  if (shown === null) notFound();
  const seed = await loadTeamTextSeed(locale, shown.texts);
  const title = partTitles()[part];
  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={title} css={pageColumn.settings}>
        <PageHeader title={title} />
        {shown.content}
      </PageStack>
    </TeamTextSeed>
  );
}
