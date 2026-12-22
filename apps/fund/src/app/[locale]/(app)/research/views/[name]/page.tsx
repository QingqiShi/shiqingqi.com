import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { List } from "@tuja/ui/components/list";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { FirstSentence } from "#src/fund/ui/first-sentence.tsx";
import { formatPercent } from "#src/fund/ui/format-percent.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { OutcomeBadge } from "#src/fund/ui/scenario-stats.tsx";
import { stockPagePath } from "#src/fund/ui/stock-page-path.ts";
import { SureText } from "#src/fund/ui/sure-text.tsx";
import { LabelledProse } from "#src/fund/ui/team-prose.tsx";
import { viewPagePath } from "#src/fund/ui/view-page-path.ts";
import { ViewTitle } from "#src/fund/ui/view-title.tsx";
import { loadOpenings, PAGE_LEAD } from "#src/fund/views/load-openings.ts";
import { loadStocksOnView, loadView } from "#src/fund/views/load-view.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

const styles = stylex.create({
  lead: { alignItems: "flex-start" },
});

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
  await requirePageSession(locale, viewPagePath(name));
  const db = getFundDb();
  const [view, stocks] = await Promise.all([
    loadView(db, name),
    loadStocksOnView(db, name),
  ]);
  if (view === null) notFound();
  const isDropped = view.status === "dropped";
  const ofTheFund = t({ en: "of the fund", zh: "占基金" });
  const partPath = (part: string) => `${viewPagePath(view.name)}/${part}`;
  const { seed, openingOf } = await loadOpenings(locale, {
    opened: [view.claim],
    shown: [
      view.title ?? keyWords(view.name),
      view.dropReason,
      view.outcome?.note,
    ],
    enough: PAGE_LEAD,
  });
  return (
    <TeamTextSeed translations={seed}>
      <PageStack
        label={t({ en: "The manager's view", zh: "大判断" })}
        css={pageColumn.settings}
      >
        <PageHeader
          size="sm"
          title={<ViewTitle name={view.name} title={view.title} />}
          description={
            <MetaLine
              facts={[
                isDropped ? (
                  t({ en: "Dropped", zh: "已放弃" })
                ) : (
                  <SureText key="sure" confidence={view.confidence} />
                ),
                t({ en: "Judged from {date}", zh: "{date}起判定" }).replace(
                  "{date}",
                  displayDate(view.checkOn, locale, "dayYear"),
                ),
                view.outcome === null ? null : (
                  <OutcomeBadge key="outcome" outcome={view.outcome} />
                ),
              ]}
            />
          }
        />
        {view.dropReason === null ? null : (
          <LabelledProse
            title={t({ en: "Why it was dropped", zh: "为什么放弃" })}
          >
            {view.dropReason}
          </LabelledProse>
        )}
        <div css={[stack.item, styles.lead]}>
          <Text as="p">
            <FirstSentence of={openingOf(view.claim)} />
          </Text>
          <Button
            href={getLocalePath(partPath("claim"), locale)}
            look="outline"
            size="sm"
          >
            {t({ en: "Read the full view", zh: "读完整判断" })}
          </Button>
        </div>
        {view.outcome?.note == null ? null : (
          <LabelledProse
            title={t({ en: "What showed the outcome", zh: "结果的依据" })}
          >
            {view.outcome.note}
          </LabelledProse>
        )}
        {stocks.length === 0 ? null : (
          <Section
            level={2}
            title={t({ en: "Stocks that rest on it", zh: "押在上面的股票" })}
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
                  valueDetail={stock.weightPct === null ? undefined : ofTheFund}
                >
                  {stock.symbol}
                </LinkRow>
              ))}
            </List>
          </Section>
        )}
        <List form="plain">
          <LinkRow
            path={partPath("chain")}
            detail={t({ en: "{n} steps", zh: "{n} 步" }).replace(
              "{n}",
              String(view.chain.length),
            )}
          >
            {t({ en: "The reasoning, step by step", zh: "一步步推下来" })}
          </LinkRow>
          <LinkRow
            path={partPath("signals")}
            detail={(view.signals.length === 1
              ? t({ en: "1 signal", zh: "1 个" })
              : t({ en: "{n} signals", zh: "{n} 个" })
            ).replace("{n}", String(view.signals.length))}
          >
            {t({ en: "What would show it wrong", zh: "什么信号说明错了" })}
          </LinkRow>
          {view.counterCase === null ? null : (
            <LinkRow
              path={partPath("counter")}
              detail={
                view.counterAnswer === null
                  ? undefined
                  : t({
                      en: "And the manager's answer",
                      zh: "以及经理的回应",
                    })
              }
            >
              {t({ en: "What the other side says", zh: "反方怎么说" })}
            </LinkRow>
          )}
          <LinkRow
            path={partPath("market")}
            detail={t({
              en: "What prices imply today",
              zh: "现在的价格意味着什么",
            })}
          >
            {t({ en: "What the market thinks", zh: "市场怎么看" })}
          </LinkRow>
        </List>
      </PageStack>
    </TeamTextSeed>
  );
}
