"use client";

import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { useLocale } from "@tuja/i18n/use-locale";
import { Badge } from "@tuja/ui/components/badge";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { List } from "@tuja/ui/components/list";
import { ListRow } from "@tuja/ui/components/list-row";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Section } from "@tuja/ui/components/section";
import { TabViewLink } from "@tuja/ui/components/tab-view";
import { Text } from "@tuja/ui/components/text";
import { fill } from "@tuja/ui/primitives/layout.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { TeamText } from "#src/translation/team-text.tsx";
import type { ViewsPage, ViewView } from "../views/load-views-page.ts";
import { displayDate } from "./display-date.ts";
import { formatPercent } from "./format-percent.ts";
import { IdealPortfolioSource } from "./ideal-portfolio-source.tsx";
import { LabelledFigure } from "./labelled-figure.tsx";
import { LabelledText } from "./labelled-text.tsx";

function ChainStep({
  link,
  position,
  weakestWhy,
}: {
  link: ViewView["chain"][number];
  position: number;
  weakestWhy: string | null;
}) {
  return (
    <ListRow
      wrap
      leading={String(position)}
      leadingSize="sm"
      leadingShape="circle"
      extra={
        <MetaLine
          facts={[
            <Badge key="kind" size="sm" intent="neutral">
              {link.kind === "fact"
                ? t({ en: "Fact", zh: "事实" })
                : t({ en: "Judgement", zh: "判断" })}
            </Badge>,
            weakestWhy === null ? null : (
              <Badge key="weakest" size="sm" intent="warning">
                {t({ en: "Weakest link", zh: "最薄弱的一环" })}
              </Badge>
            ),
          ]}
        />
      }
      below={
        <div css={fill.inline}>
          <Disclosure
            look="inline"
            summary={
              weakestWhy === null
                ? t({ en: "Evidence", zh: "依据" })
                : t({
                    en: "Evidence, and why it may be wrong",
                    zh: "依据，以及可能出错的原因",
                  })
            }
          >
            <div css={stack.item}>
              <Text>
                <TeamText>{link.evidence}</TeamText>
              </Text>
              {weakestWhy === null ? null : (
                <Section
                  level={4}
                  title={t({ en: "Why it may be wrong", zh: "可能出错的原因" })}
                >
                  <Text>
                    <TeamText>{weakestWhy}</TeamText>
                  </Text>
                </Section>
              )}
            </div>
          </Disclosure>
        </div>
      }
    >
      <TeamText>{link.step}</TeamText>
    </ListRow>
  );
}

/** A view in full: what it says will happen, what prices imply, the cases on it with their targets, its chain, its signals and the case against it. */
export function ViewDetail({
  view,
  ideal,
}: {
  view: ViewView;
  ideal: ViewsPage["ideal"];
}) {
  const locale = useLocale();
  const checkBy = t({ en: "Check by {date}", zh: "{date}前检验" });
  const target = t({ en: "{figure} target", zh: "目标 {figure}" });
  const notInIdeal = t({
    en: "not in the ideal portfolio",
    zh: "不在理想组合中",
  });
  return (
    <>
      <div css={stack.group}>
        {view.dropReason === null ? null : (
          <LabelledText
            title={t({ en: "Why it was dropped", zh: "为什么放弃" })}
          >
            <TeamText>{view.dropReason}</TeamText>
          </LabelledText>
        )}
        <LabelledText
          title={t({ en: "What will happen", zh: "会发生什么" })}
          description={t({
            en: "Judged from {date}",
            zh: "{date}起判定",
          }).replace("{date}", displayDate(view.checkOn, locale, "dayYear"))}
        >
          <TeamText>{view.claim}</TeamText>
        </LabelledText>
        <LabelledText
          title={t({ en: "What prices imply", zh: "当前价格隐含的看法" })}
        >
          <TeamText>{view.marketBelieves}</TeamText>
        </LabelledText>
        {view.outcome?.note == null ? null : (
          <LabelledText
            title={t({ en: "What showed the outcome", zh: "结果的依据" })}
          >
            <TeamText>{view.outcome.note}</TeamText>
          </LabelledText>
        )}
      </div>
      {view.cases.length === 0 ? null : (
        <Section
          level={2}
          look="heading"
          title={t({ en: "Cases that rest on it", zh: "以此为依据的股票" })}
          description={
            ideal === null ? undefined : (
              <IdealPortfolioSource
                ideal={ideal}
                template={t({
                  en: "Each target is the stock's share of the fund in the ideal portfolio of {date}.",
                  zh: "目标是{date}理想组合给每只股票的仓位。",
                })}
              />
            )
          }
        >
          <List>
            {view.cases.map((symbol) => {
              const targetPct = ideal?.targetPctBySymbol[symbol];
              return (
                <ListRow
                  key={symbol}
                  href={getLocalePath(
                    `/cases/${encodeURIComponent(symbol)}`,
                    locale,
                  )}
                  linkComponent={TabViewLink}
                  value={
                    ideal === null ? undefined : targetPct === undefined ? (
                      <Text as="span" look="bodySmall" tone="muted">
                        {notInIdeal}
                      </Text>
                    ) : (
                      <LabelledFigure
                        template={target}
                        figure={formatPercent(targetPct)}
                      />
                    )
                  }
                >
                  {symbol}
                </ListRow>
              );
            })}
          </List>
        </Section>
      )}
      <Section
        level={2}
        look="heading"
        title={t({ en: "The chain of cause and effect", zh: "因果链" })}
        description={t({
          en: "Each step leads to the next. Open a step for its evidence.",
          zh: "每一步引出下一步。展开一步可看它的依据。",
        })}
      >
        <List>
          {view.chain.map((link, index) => (
            <ChainStep
              key={link.step}
              link={link}
              position={index + 1}
              weakestWhy={
                index + 1 === view.weakestLink.step
                  ? view.weakestLink.why
                  : null
              }
            />
          ))}
        </List>
      </Section>
      <Section
        level={2}
        look="heading"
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
          level={2}
          look="heading"
          title={t({
            en: "The strongest case against it",
            zh: "最有力的反方观点",
          })}
        >
          <div css={stack.group}>
            <LabelledText title={t({ en: "What it says", zh: "反方怎么说" })}>
              <TeamText>{view.counterCase}</TeamText>
            </LabelledText>
            <LabelledText
              title={t({ en: "The answer to it", zh: "对反方的回应" })}
            >
              <TeamText>{view.counterAnswer}</TeamText>
            </LabelledText>
          </div>
        </Section>
      )}
    </>
  );
}
