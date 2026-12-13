"use client";

import { t } from "@tuja/i18n";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Section } from "@tuja/ui/components/section";
import { TeamText } from "#src/translation/team-text.tsx";
import { useTeamText } from "#src/translation/use-team-texts.ts";
import type { ViewView } from "../views/load-views-page.ts";
import { marketToday } from "../views/market-today.ts";
import { OutcomeBadge } from "./case-facts-line.tsx";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";
import { ViewTitle } from "./view-title.tsx";

function WeakestLinkWhy({ why }: { why: string }) {
  const { text } = useTeamText(why);
  return t({
    en: "Why it may be wrong: {why}",
    zh: "可能出错的原因：{why}",
  }).replace("{why}", () => text);
}

function ChainStep({
  link,
  position,
  weakest,
}: {
  link: ViewView["chain"][number];
  position: number;
  weakest: ViewView["weakestLink"] | null;
}) {
  return (
    <ListRow
      wrap
      leading={String(position)}
      leadingSize="sm"
      leadingShape="circle"
      detail={<TeamText>{link.evidence}</TeamText>}
      extra={[
        <MetaLine
          key="kind"
          facts={[
            <Badge key="kind" size="sm" intent="neutral">
              {link.kind === "fact"
                ? t({ en: "Fact", zh: "事实" })
                : t({ en: "Judgement", zh: "判断" })}
            </Badge>,
            weakest === null ? null : (
              <Badge key="weakest" size="sm" intent="warning">
                {t({ en: "Weakest link", zh: "最薄弱的一环" })}
              </Badge>
            ),
          ]}
        />,
        weakest === null ? null : (
          <WeakestLinkWhy key="why" why={weakest.why} />
        ),
      ]}
    >
      <TeamText>{link.step}</TeamText>
    </ListRow>
  );
}

/** A held view in full: its claim, what prices imply, its chain, its signals and the case against it. */
export function HeldView({ view }: { view: ViewView }) {
  const locale = useLocale();
  const checkBy = t({ en: "Check by {date}", zh: "{date}前检验" });
  return (
    <Section
      level={2}
      look="heading"
      title={<ViewTitle name={view.name} title={view.title} />}
      description={
        <MetaLine
          facts={[
            view.title === null ? null : view.name,
            t({ en: "Written {date}", zh: "{date}写" }).replace(
              "{date}",
              displayDate(
                marketToday(new Date(view.writtenAt)),
                locale,
                "dayYear",
              ),
            ),
            t({ en: "Version {n}", zh: "第 {n} 版" }).replace(
              "{n}",
              String(view.version),
            ),
            t({ en: "{pct} confident", zh: "把握 {pct}" }).replace(
              "{pct}",
              formatPercent(view.confidence * 100, { digits: 0 }),
            ),
            view.outcome === null ? null : (
              <OutcomeBadge key="outcome" outcome={view.outcome} />
            ),
          ]}
        />
      }
    >
      <List>
        <ListRow
          wrap
          detail={<TeamText>{view.claim}</TeamText>}
          extra={t({
            en: "Judged from {date}",
            zh: "{date}起判定",
          }).replace("{date}", displayDate(view.checkOn, locale, "dayYear"))}
        >
          {t({ en: "What will happen", zh: "会发生什么" })}
        </ListRow>
        <ListRow wrap detail={<TeamText>{view.marketBelieves}</TeamText>}>
          {t({ en: "What prices imply", zh: "当前价格隐含的看法" })}
        </ListRow>
        {view.cases.length === 0 ? null : (
          <ListRow wrap detail={view.cases.join(", ")}>
            {t({ en: "Cases that rest on it", zh: "以此为依据的股票" })}
          </ListRow>
        )}
        {view.outcome?.note == null ? null : (
          <ListRow wrap detail={<TeamText>{view.outcome.note}</TeamText>}>
            {t({ en: "What showed the outcome", zh: "结果的依据" })}
          </ListRow>
        )}
      </List>
      <Section title={t({ en: "The chain of cause and effect", zh: "因果链" })}>
        <List>
          {view.chain.map((link, index) => (
            <ChainStep
              key={link.step}
              link={link}
              position={index + 1}
              weakest={
                index + 1 === view.weakestLink.step ? view.weakestLink : null
              }
            />
          ))}
        </List>
      </Section>
      <Section
        title={t({
          en: "Signals that would show it wrong",
          zh: "会证明它错了的信号",
        })}
      >
        <List>
          {view.signals.map((signal) => (
            <ListRow
              key={signal.signal}
              wrap
              detail={checkBy.replace(
                "{date}",
                displayDate(signal.checkBy, locale, "dayYear"),
              )}
            >
              <TeamText>{signal.signal}</TeamText>
            </ListRow>
          ))}
        </List>
      </Section>
      {view.counterCase === null || view.counterAnswer === null ? null : (
        <Section
          title={t({
            en: "The strongest case against it",
            zh: "最有力的反方观点",
          })}
        >
          <List>
            <ListRow wrap detail={<TeamText>{view.counterCase}</TeamText>}>
              {t({ en: "What it says", zh: "反方怎么说" })}
            </ListRow>
            <ListRow wrap detail={<TeamText>{view.counterAnswer}</TeamText>}>
              {t({ en: "The answer to it", zh: "对反方的回应" })}
            </ListRow>
          </List>
        </Section>
      )}
    </Section>
  );
}
