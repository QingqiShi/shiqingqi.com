"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { RouterLink } from "@tuja/next-links/router-link";
import { Anchor } from "@tuja/ui/components/anchor";
import { Badge } from "@tuja/ui/components/badge";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { TextSwap } from "@tuja/ui/components/text-swap";
import { fill } from "@tuja/ui/primitives/layout.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamMarkdown } from "#src/translation/team-markdown.tsx";
import { TeamText } from "#src/translation/team-text.tsx";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import type {
  QuestionCounts,
  QuestionRow,
  QuestionsPage,
  SubjectLabel,
} from "../views/load-questions-page.ts";
import { marketToday } from "../views/market-today.ts";
import { displayDate } from "./display-date.ts";
import { keyWords } from "./key-words.ts";
import { LinkRow } from "./link-row.tsx";
import { stockPagePath } from "./stock-page-path.ts";
import { viewPagePath } from "./view-page-path.ts";

type Result = NonNullable<QuestionRow["closed"]>["result"];

/** How a question was closed, in a few words. */
export function useResultText(): (result: Result) => string {
  const texts: Record<Result, string> = {
    answered: t({ en: "Answered", zh: "查清了" }),
    does_not_matter: t({
      en: "Would not change the decision",
      zh: "不影响决定",
    }),
    judged: t({
      en: "Nobody can know yet, so judged",
      zh: "没法查清，已下判断",
    }),
  };
  return (result) => texts[result];
}

function SubjectLink({ path, children }: { path: string; children: string }) {
  return (
    <Anchor
      linkComponent={RouterLink}
      href={getLocalePath(path, useLocale())}
      newTabLabel=""
      tone="muted"
    >
      {children}
    </Anchor>
  );
}

function ViewLink({
  about: { name, title },
}: {
  about: Extract<SubjectLabel, { kind: "view" }>;
}) {
  const { text, translating } = useTeamText(title ?? keyWords(name));
  return (
    <TextSwap as="span" text={text} pending={translating}>
      {(words) => <SubjectLink path={viewPagePath(name)}>{words}</SubjectLink>}
    </TextSwap>
  );
}

/** The stock or the view that a question is about. */
function Subject({ about }: { about: SubjectLabel }) {
  return about.kind === "stock" ? (
    <SubjectLink path={stockPagePath(about.symbol)}>{about.symbol}</SubjectLink>
  ) : (
    <ViewLink about={about} />
  );
}

function Question({
  row: { question, openedAt, findings, findingsAt, closed, about },
  hasSubject,
}: {
  row: QuestionRow;
  hasSubject: boolean;
}) {
  const locale = useLocale();
  const resultText = useResultText();
  const dated = (text: string, at: string) =>
    text.replace("{date}", displayDate(marketToday(new Date(at)), locale));
  const openedText = t({ en: "Opened {date}", zh: "{date}提出" });
  const foundText = t({ en: "Latest findings {date}", zh: "{date}有进展" });
  const nothingText = t({ en: "No findings yet", zh: "还没有进展" });
  const closedText = t({ en: "Closed {date}", zh: "{date}结束" });
  return (
    <ListRow
      wrap
      extra={
        <MetaLine
          moves
          facts={[
            hasSubject ? <Subject key="subject" about={about} /> : null,
            closed === null ? null : (
              <Badge key="result" size="sm" intent="neutral">
                {resultText(closed.result)}
              </Badge>
            ),
            closed === null
              ? dated(openedText, openedAt)
              : dated(closedText, closed.at),
            closed !== null
              ? null
              : findingsAt === null
                ? nothingText
                : dated(foundText, findingsAt),
          ]}
        />
      }
      below={
        closed === null && findings === null ? undefined : (
          <div css={fill.inline}>
            <Disclosure
              look="inline"
              summary={
                closed === null
                  ? t({ en: "What is known so far", zh: "目前查到的" })
                  : closed.result === "answered"
                    ? t({ en: "The answer", zh: "答案" })
                    : closed.result === "judged"
                      ? t({ en: "The judgement", zh: "经理的判断" })
                      : t({ en: "Why not", zh: "为什么不影响" })
              }
            >
              <div css={stack.item}>
                {closed === null ? null : (
                  <TeamMarkdown keepLines>{closed.answer}</TeamMarkdown>
                )}
                {findings === null ? null : closed === null ? (
                  <TeamMarkdown keepLines>{findings}</TeamMarkdown>
                ) : (
                  <Section
                    level={4}
                    title={t({ en: "What was found", zh: "查到了什么" })}
                  >
                    <TeamMarkdown keepLines>{findings}</TeamMarkdown>
                  </Section>
                )}
              </div>
            </Disclosure>
          </div>
        )
      }
    >
      <TeamText>{question}</TeamText>
    </ListRow>
  );
}

/** The questions that the manager works on, then those that it closed, each with what it found one press away. */
export function QuestionList({
  questions: { open, closed },
  hasSubject,
}: {
  questions: QuestionsPage;
  /** Whether each question names the stock or the view that it is about. */
  hasSubject: boolean;
}) {
  return (
    <>
      {open.length === 0 ? (
        <Text as="p" tone="muted">
          {t({
            en: "The manager has no open question now.",
            zh: "经理现在没有待查的问题。",
          })}
        </Text>
      ) : (
        <List form="plain">
          {open.map((row) => (
            <Question key={row.id} row={row} hasSubject={hasSubject} />
          ))}
        </List>
      )}
      {closed.length === 0 ? null : (
        <Section
          level={2}
          look="heading"
          title={t({ en: "Closed", zh: "已经结束" })}
        >
          <List form="plain">
            {closed.map((row) => (
              <Question key={row.id} row={row} hasSubject={hasSubject} />
            ))}
          </List>
        </Section>
      )}
    </>
  );
}

/** A row that opens a page of questions, with how many are open; nothing when there are none at all. */
export function QuestionsRow({
  counts: { open, all },
  path,
}: {
  counts: QuestionCounts;
  path: string;
}) {
  const oneText = t({ en: "1 still open", zh: "1 个还在查" });
  const openText = t({ en: "{n} still open", zh: "{n} 个还在查" });
  const closedText = t({ en: "All closed", zh: "都已结束" });
  if (all === 0) return null;
  return (
    <LinkRow
      path={path}
      detail={
        open === 0
          ? closedText
          : (open === 1 ? oneText : openText).replace("{n}", String(open))
      }
    >
      {t({ en: "Open questions", zh: "待查问题" })}
    </LinkRow>
  );
}
