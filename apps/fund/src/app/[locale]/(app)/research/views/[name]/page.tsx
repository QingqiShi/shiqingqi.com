import { t } from "@tuja/i18n";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Disclosure } from "@tuja/ui/components/disclosure";
import { Heading } from "@tuja/ui/components/heading";
import { List } from "@tuja/ui/components/list";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { openPage } from "#src/auth/open-page.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { nextCheck } from "#src/fund/decisions/next-check.ts";
import { viewConditions } from "#src/fund/ui/case-signals.ts";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { FirstSentence } from "#src/fund/ui/first-sentence.tsx";
import { formatPercent } from "#src/fund/ui/format-percent.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { NextCheckVoice } from "#src/fund/ui/next-check-voice.tsx";
import { QuestionsRow } from "#src/fund/ui/question-list.tsx";
import { OutcomeBadge } from "#src/fund/ui/scenario-stats.tsx";
import { stockPagePath } from "#src/fund/ui/stock-page-path.ts";
import { LabelledProse } from "#src/fund/ui/team-prose.tsx";
import { viewPagePath } from "#src/fund/ui/view-page-path.ts";
import { ViewReasoning } from "#src/fund/ui/view-reasoning.tsx";
import { ViewStake } from "#src/fund/ui/view-stake.tsx";
import { ViewTitle } from "#src/fund/ui/view-title.tsx";
import { Voice } from "#src/fund/ui/voice.tsx";
import { loadOpenings } from "#src/fund/views/load-openings.ts";
import { countQuestions } from "#src/fund/views/load-questions-page.ts";
import { loadStocksOnView, loadView } from "#src/fund/views/load-view.ts";
import { marketToday } from "#src/fund/views/market-today.ts";
import { heldOn } from "#src/fund/views/stocks-on.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

interface Props {
  params: Promise<{ locale: string; name: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  validateLocale((await params).locale);
  return { title: t({ en: "The manager's view", zh: "大判断" }) };
}

export default async function Page({ params }: Props) {
  const { locale: rawLocale, name: rawName } = await params;
  const locale = validateLocale(rawLocale);
  const name = decodeURIComponent(rawName);
  await openPage(locale, viewPagePath(name));
  const db = getFundDb();
  const [view, stocks, questions] = await Promise.all([
    loadView(db, name),
    loadStocksOnView(db, name),
    countQuestions(db, { view: name }),
  ]);
  if (view === null) notFound();
  const today = marketToday();
  const isDropped = view.status === "dropped";
  const holdings = heldOn(stocks);
  const signals = viewConditions(view);
  const next = isDropped ? null : nextCheck(signals, today);
  const weakest = view.chain[view.weakestLink.step - 1];
  const ofTheFund = t({ en: "of the fund", zh: "占基金" });
  const partPath = (part: string) => `${viewPagePath(view.name)}/${part}`;
  const { seed, openingOf } = await loadOpenings(locale, {
    opened: view.counterCase === null ? [] : [view.counterCase],
    shown: [
      view.title ?? keyWords(view.name),
      next?.condition,
      view.dropReason,
      view.outcome?.note,
      weakest.step,
    ],
  });
  return (
    <TeamTextSeed translations={seed}>
      <PageStack
        label={t({ en: "The manager's view", zh: "大判断" })}
        css={pageColumn.settings}
      >
        <header css={stack.item}>
          <Heading level={1}>
            <ViewTitle name={view.name} title={view.title} />
          </Heading>
          <div css={stack.text}>
            {isDropped && holdings.length === 0 ? null : (
              <ViewStake
                holdings={holdings}
                confidence={isDropped ? null : view.confidence}
              />
            )}
            <Text as="div" look="bodySmall" tone="muted">
              <MetaLine
                facts={[
                  isDropped ? t({ en: "Dropped", zh: "已放弃" }) : null,
                  t({ en: "Judged from {date}", zh: "{date}起判定" }).replace(
                    "{date}",
                    displayDate(view.checkOn, locale, "dayYear"),
                  ),
                  view.outcome === null ? null : (
                    <OutcomeBadge key="outcome" outcome={view.outcome} />
                  ),
                ]}
              />
            </Text>
          </div>
        </header>
        {view.dropReason === null ? null : (
          <LabelledProse
            title={t({ en: "Why it was dropped", zh: "为什么放弃" })}
          >
            {view.dropReason}
          </LabelledProse>
        )}
        {view.outcome?.note == null ? null : (
          <LabelledProse
            title={t({ en: "What showed the outcome", zh: "结果的依据" })}
          >
            {view.outcome.note}
          </LabelledProse>
        )}
        {view.counterCase === null && next === null ? null : (
          <List form="plain">
            {view.counterCase === null ? null : (
              <Voice
                who="bear"
                path={partPath("counter")}
                source={
                  view.counterAnswer === null
                    ? t({ en: "The other side", zh: "反方" })
                    : t({
                        en: "The other side, and the manager's answer",
                        zh: "反方，以及经理的回应",
                      })
                }
              >
                <FirstSentence of={openingOf(view.counterCase)} />
              </Voice>
            )}
            {next === null ? null : (
              <NextCheckVoice
                group={{ kind: "wrongIf", items: signals }}
                today={today}
                path={partPath("signals")}
              />
            )}
          </List>
        )}
        <ViewReasoning
          path={partPath("chain")}
          steps={view.chain.length}
          weakest={view.weakestLink.step}
          weakestStep={weakest.step}
        />
        <div css={stack.rows}>
          <List form="plain">
            <LinkRow path={partPath("claim")}>
              {t({ en: "The full view", zh: "完整判断" })}
            </LinkRow>
            <QuestionsRow counts={questions} path={partPath("questions")} />
            {isDropped ? (
              <LinkRow path={partPath("signals")}>
                {t({ en: "What would show it wrong", zh: "什么信号说明错了" })}
              </LinkRow>
            ) : null}
          </List>
          {stocks.length === 0 ? null : (
            <Disclosure
              summary={
                <Text as="span" look="body" weight="semibold">
                  {t({ en: "Stocks that rest on it", zh: "依据它的股票" })}
                </Text>
              }
              trailing={
                <Text as="span" look="bodySmall" tone="muted" numeric>
                  {t({ en: "{n}", zh: "{n} 只" }).replace(
                    "{n}",
                    String(stocks.length),
                  )}
                </Text>
              }
            >
              <List form="plain">
                {stocks.map((stock) => (
                  <LinkRow
                    key={stock.symbol}
                    path={stockPagePath(stock.symbol)}
                    detail={stock.name}
                    value={
                      stock.weightPct === null
                        ? undefined
                        : formatPercent(stock.weightPct, { digits: 0 })
                    }
                    valueDetail={
                      stock.weightPct === null ? undefined : ofTheFund
                    }
                  >
                    {stock.symbol}
                  </LinkRow>
                ))}
              </List>
            </Disclosure>
          )}
          <List form="plain">
            <LinkRow path={partPath("market")}>
              {t({ en: "What the market thinks", zh: "市场怎么看" })}
            </LinkRow>
          </List>
        </div>
      </PageStack>
    </TeamTextSeed>
  );
}
