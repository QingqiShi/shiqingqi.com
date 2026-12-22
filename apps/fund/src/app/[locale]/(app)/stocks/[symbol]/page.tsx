import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { SupportedLocale } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { List } from "@tuja/ui/components/list";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { Text } from "@tuja/ui/components/text";
import { align } from "@tuja/ui/primitives/flex.stylex";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { navClose } from "#src/fund/ledger/nav-close.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { caseReasonText } from "#src/fund/ui/case-reason-text.ts";
import { CaseReasonTitle } from "#src/fund/ui/case-reason-title.tsx";
import { SignalsTitle } from "#src/fund/ui/case-reason.tsx";
import {
  caseSignals,
  type CaseSignalGroup,
} from "#src/fund/ui/case-signals.ts";
import { CaseValuation } from "#src/fund/ui/case-valuation.tsx";
import { displayDate } from "#src/fund/ui/display-date.ts";
import { FirstSentence } from "#src/fund/ui/first-sentence.tsx";
import { formatPercent } from "#src/fund/ui/format-percent.ts";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { LivePrices } from "#src/fund/ui/live-prices.tsx";
import { PositionFigures } from "#src/fund/ui/position-figures.tsx";
import { OutcomeBadge } from "#src/fund/ui/scenario-stats.tsx";
import { stockPagePath } from "#src/fund/ui/stock-page-path.ts";
import { Today } from "#src/fund/ui/today.tsx";
import { TodoBlock } from "#src/fund/ui/todo-block.tsx";
import { viewPagePath } from "#src/fund/ui/view-page-path.ts";
import { ViewTitle } from "#src/fund/ui/view-title.tsx";
import { loadTodo } from "#src/fund/views/load-desk.ts";
import { loadFundNow } from "#src/fund/views/load-fund-state.ts";
import { loadOpenings, PAGE_LEAD } from "#src/fund/views/load-openings.ts";
import {
  countStockRecords,
  loadStockCase,
  loadStockName,
  stockSymbol,
  type StockCase,
} from "#src/fund/views/load-stock-case.ts";
import { marketToday } from "#src/fund/views/market-today.ts";
import { positionViews } from "#src/fund/views/position-views.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";
import { TeamText } from "#src/translation/team-text.tsx";

interface Props {
  params: Promise<{ locale: string; symbol: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, symbol } = await params;
  validateLocale(locale);
  return { title: stockSymbol(decodeURIComponent(symbol)) };
}

/** How a stock that the fund passed on has moved since, against the index. */
function SincePassed({
  entry,
  locale,
}: {
  entry: StockCase["entry"];
  locale: SupportedLocale;
}) {
  const pct = (value: number | null) =>
    value === null ? "—" : formatPercent(value, { signed: true });
  return (
    <Text as="p" look="bodySmall" tone="muted" numeric>
      {t({
        en: "{pct} since we passed on {date}, the S&P 500 {index}",
        zh: "{date}放弃以来 {pct}，同期标普 500 {index}",
      })
        .replace(
          "{date}",
          displayDate(marketToday(new Date(entry.writtenAt)), locale),
        )
        .replace("{pct}", pct(entry.returnSinceWrittenPct))
        .replace("{index}", pct(entry.sp500ReturnSinceWrittenPct))}
    </Text>
  );
}

/** How many signals or conditions a group has. */
function SignalCount({ group }: { group: CaseSignalGroup }) {
  const n = group.items.length;
  const text =
    group.kind === "wrongIf"
      ? n === 1
        ? t({ en: "1 signal", zh: "1 个信号" })
        : t({ en: "{n} signals", zh: "{n} 个信号" })
      : n === 1
        ? t({ en: "1 condition", zh: "1 个条件" })
        : t({ en: "{n} conditions", zh: "{n} 个条件" });
  return text.replace("{n}", String(n));
}

export default async function Page({ params }: Props) {
  const { locale: rawLocale, symbol: rawSymbol } = await params;
  const locale = validateLocale(rawLocale);
  const symbol = stockSymbol(decodeURIComponent(rawSymbol));
  await requirePageSession(locale, stockPagePath(symbol));
  const db = getFundDb();
  const now = new Date();
  const today = marketToday(now);
  const provider = marketProviderFor(devLocalDbDir());
  const fund = loadFundNow(db, { today });
  const [state, todo, current, records] = await Promise.all([
    fund,
    loadTodo(db, fund, { provider, now, today, symbol }),
    loadStockCase(db, symbol, { provider, now }),
    countStockRecords(db, symbol),
  ]);
  const position = positionViews(state).find((held) => held.symbol === symbol);
  if (
    current === null &&
    position === undefined &&
    records.tradeLogLines === 0
  ) {
    notFound();
  }
  const name =
    current?.name ?? position?.name ?? (await loadStockName(db, symbol));
  const entry = current?.entry ?? null;
  const isHeld = position !== undefined;
  const views = entry?.views ?? [];
  const signals = entry === null ? [] : caseSignals(entry);
  const restsOn = t({ en: "The view it rests on", zh: "依据的大判断" });
  const { seed, openingOf } = await loadOpenings(locale, {
    opened:
      entry === null || entry.conclusion !== null
        ? []
        : [caseReasonText(entry)],
    shown: {
      todo,
      conclusion: entry?.conclusion,
      views: views.map((view) => current?.viewTitles[view] ?? keyWords(view)),
    },
    enough: PAGE_LEAD,
  });
  const page = (
    <PageStack label={symbol} css={pageColumn.settings}>
      <PageHeader title={symbol} description={name} />
      {position === undefined ? null : (
        <PositionFigures
          position={position}
          close={navClose(state.portfolio.positions)}
          startClose={state.start?.baseDate ?? null}
        />
      )}
      <TodoBlock {...todo} today={state.today} />
      {entry === null ? (
        <Text as="p" tone="muted">
          {t({
            en: "The manager has not written why it holds this stock.",
            zh: "经理还没有写为什么持有这只股票。",
          })}
        </Text>
      ) : (
        <Section
          level={2}
          title={<CaseReasonTitle decision={entry.decision} isHeld={isHeld} />}
          actions={<OutcomeBadge outcome={entry.outcome} />}
        >
          <div css={[stack.tight, align.start]}>
            <Text as="p">
              {entry.conclusion === null ? (
                <FirstSentence of={openingOf(caseReasonText(entry))} />
              ) : (
                <TeamText>{entry.conclusion}</TeamText>
              )}
            </Text>
            {entry.decision === "pass" ? (
              <SincePassed entry={entry} locale={locale} />
            ) : null}
            {entry.decision === "pass" && isHeld ? (
              <Text as="p" look="bodySmall" tone="muted">
                {t({
                  en: "The fund still holds shares of it.",
                  zh: "基金手里还有它的股票。",
                })}
              </Text>
            ) : null}
            <Button
              href={getLocalePath(stockPagePath(symbol, "reason"), locale)}
              look="outline"
              size="sm"
            >
              {t({ en: "Read the full reason", zh: "读完整理由" })}
            </Button>
          </div>
        </Section>
      )}
      {current === null || current.written === null ? null : (
        <Section
          level={2}
          title={t({
            en: "What the manager thinks it is worth",
            zh: "经理的估价",
          })}
        >
          <CaseValuation
            written={current.written}
            latestClose={current.entry.latestClose}
            confidence={current.entry.confidence ?? null}
            today={today}
          />
        </Section>
      )}
      <List form="plain">
        {signals.map((group) => (
          <LinkRow
            key={group.kind}
            path={stockPagePath(symbol, "signals")}
            detail={<SignalCount group={group} />}
          >
            <SignalsTitle kind={group.kind} />
          </LinkRow>
        ))}
        {entry?.bearCase == null ? null : (
          <LinkRow
            path={stockPagePath(symbol, "bear")}
            detail={
              entry.bearAnswer == null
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
        {views.map((view) => (
          <LinkRow
            key={view}
            path={viewPagePath(view)}
            detail={<ViewTitle name={view} title={current?.viewTitles[view]} />}
          >
            {restsOn}
          </LinkRow>
        ))}
        {records.tradeLogLines === 0 ? null : (
          <LinkRow
            path={stockPagePath(symbol, "trades")}
            detail={(records.tradeLogLines === 1
              ? t({ en: "1 entry", zh: "1 条" })
              : t({ en: "{n} entries", zh: "{n} 条" })
            ).replace("{n}", String(records.tradeLogLines))}
          >
            {t({ en: "Trades", zh: "买卖记录" })}
          </LinkRow>
        )}
        {records.versions < 2 ? null : (
          <LinkRow
            path={stockPagePath(symbol, "versions")}
            detail={t({
              en: "{n} versions",
              zh: "共 {n} 版",
            }).replace("{n}", String(records.versions))}
          >
            {t({ en: "How the reason changed", zh: "历次版本" })}
          </LinkRow>
        )}
      </List>
    </PageStack>
  );
  return (
    <TeamTextSeed translations={seed}>
      <Today date={today}>
        {isHeld ? (
          <LivePrices book={state.bookStamp} newestClose={state.newestClose}>
            {page}
          </LivePrices>
        ) : (
          page
        )}
      </Today>
    </TeamTextSeed>
  );
}
