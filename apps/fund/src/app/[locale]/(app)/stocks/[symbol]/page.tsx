import { t } from "@tuja/i18n";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { List } from "@tuja/ui/components/list";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { openPage } from "#src/auth/open-page.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { caseReasonText } from "#src/fund/decisions/case-reason-text.ts";
import { expectedReturn } from "#src/fund/decisions/expected-return.ts";
import { nextCheck } from "#src/fund/decisions/next-check.ts";
import { averageCostToday } from "#src/fund/ledger/average-cost.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { formatShares } from "#src/fund/orders/format-price.ts";
import type { Close, ValuedPosition } from "#src/fund/types.ts";
import { CaseReasonTitle } from "#src/fund/ui/case-reason-title.tsx";
import { caseSignals } from "#src/fund/ui/case-signals.ts";
import { FirstSentence } from "#src/fund/ui/first-sentence.tsx";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { LinkRow } from "#src/fund/ui/link-row.tsx";
import { LivePrices } from "#src/fund/ui/live-prices.tsx";
import { NextCheckVoice } from "#src/fund/ui/next-check-voice.tsx";
import { PositionNotes } from "#src/fund/ui/position-figures.tsx";
import { QuestionsRow } from "#src/fund/ui/question-list.tsx";
import { OutcomeBadge } from "#src/fund/ui/scenario-stats.tsx";
import { SincePassText, StockHero } from "#src/fund/ui/stock-hero.tsx";
import { stockPagePath } from "#src/fund/ui/stock-page-path.ts";
import { SureText } from "#src/fund/ui/sure-text.tsx";
import { Today } from "#src/fund/ui/today.tsx";
import { TodoBlock } from "#src/fund/ui/todo-block.tsx";
import { viewPagePath } from "#src/fund/ui/view-page-path.ts";
import { ViewTitle } from "#src/fund/ui/view-title.tsx";
import { Voice } from "#src/fund/ui/voice.tsx";
import { loadTodo } from "#src/fund/views/load-desk.ts";
import { loadFundNow } from "#src/fund/views/load-fund-state.ts";
import { loadOpenings } from "#src/fund/views/load-openings.ts";
import {
  loadLatestClose,
  loadPriceLine,
} from "#src/fund/views/load-price-line.ts";
import { countQuestions } from "#src/fund/views/load-questions-page.ts";
import {
  countStockRecords,
  loadStockCase,
  loadStockName,
  stockSymbol,
} from "#src/fund/views/load-stock-case.ts";
import { marketToday } from "#src/fund/views/market-today.ts";
import { positionViews } from "#src/fund/views/position-views.ts";
import { priceLineRange } from "#src/fund/views/price-line-range.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";
import { TeamText } from "#src/translation/team-text.tsx";

/** The close that the fund values its shares of a stock at. */
function closeOf(holding: ValuedPosition | undefined): Close | null {
  return holding === undefined ||
    holding.price === null ||
    holding.priceDate === null
    ? null
    : { close: holding.price, date: holding.priceDate };
}

interface Props {
  params: Promise<{ locale: string; symbol: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, symbol } = await params;
  validateLocale(locale);
  return { title: stockSymbol(decodeURIComponent(symbol)) };
}

export default async function Page({ params }: Props) {
  const { locale: rawLocale, symbol: rawSymbol } = await params;
  const locale = validateLocale(rawLocale);
  const symbol = stockSymbol(decodeURIComponent(rawSymbol));
  const reader = await openPage(locale, stockPagePath(symbol));
  const db = getFundDb();
  const now = new Date();
  const today = marketToday(now);
  const provider = marketProviderFor(devLocalDbDir());
  const fund = loadFundNow(db, { today });
  const [state, todo, current, records, questions] = await Promise.all([
    fund,
    loadTodo(db, fund, { provider, now, today, symbol, reader }),
    loadStockCase(db, symbol, { provider, now }),
    countStockRecords(db, symbol),
    countQuestions(db, { symbol }),
  ]);
  const position =
    positionViews(state).find((held) => held.symbol === symbol) ?? null;
  if (
    current === null &&
    position === null &&
    records.tradeLogLines === 0 &&
    questions.all === 0
  ) {
    notFound();
  }
  const name =
    current?.name ?? position?.name ?? (await loadStockName(db, symbol));
  const entry = current?.entry ?? null;
  const isHeld = position !== null;
  const expected =
    entry === null
      ? null
      : expectedReturn(entry, {
          averageCost: averageCostToday(
            {
              positions: state.portfolio.positions,
              unconfirmedSplits: state.unconfirmedSplits,
            },
            symbol,
          ),
          splits: current?.splits ?? [],
          today,
        });
  const passed = current?.passed ?? null;
  const holding = state.portfolio.positions.find(
    (held) => held.symbol === symbol,
  );
  const latestClose =
    entry?.latestClose ??
    closeOf(holding) ??
    (await loadLatestClose(db, symbol, today));
  const { from, marks } = priceLineRange({
    symbol,
    fills: state.fills,
    lots: holding?.lots ?? [],
    passedOn: passed?.on ?? null,
    today,
  });
  const line = loadPriceLine(db, {
    symbol,
    from,
    kept: marks.map(({ date }) => date),
    splits: current?.splits ?? null,
    provider,
    now,
  });
  const views = entry?.views ?? [];
  const signals = entry === null ? undefined : caseSignals(entry).at(0);
  const reason =
    entry === null || entry.conclusion !== null ? null : caseReasonText(entry);
  const bearCase = entry?.bearCase ?? null;
  const hasTrades = isHeld || records.tradeLogLines > 0;
  const hasVersions = records.versions >= 2;
  const restsOn = t({ en: "The view it rests on", zh: "依据的大判断" });
  const { seed, openingOf } = await loadOpenings(locale, {
    opened: [reason, bearCase].filter((text) => text !== null),
    shown: {
      todo,
      conclusion: entry?.conclusion,
      check: signals && nextCheck(signals.items, today)?.condition,
      views: views.map((view) => current?.viewTitles[view] ?? keyWords(view)),
    },
  });
  const page = (
    <PageStack label={symbol} css={pageColumn.settings}>
      <div css={stack.item}>
        <PageHeader
          title={
            name === null ? (
              symbol
            ) : (
              <>
                {symbol}{" "}
                <Text as="span" look="body" tone="muted">
                  {name}
                </Text>
              </>
            )
          }
        />
        <StockHero
          symbol={symbol}
          position={position}
          passed={passed}
          latestClose={latestClose}
          line={line}
          marks={marks}
          written={current?.written ?? null}
          expected={expected}
          today={today}
        />
      </div>
      {position === null ? null : <PositionNotes position={position} />}
      {position === null || passed === null ? null : (
        <div css={stack.text}>
          <Text as="p" look="bodySmall" tone="muted">
            {t({
              en: "The manager passed on it, but the fund still holds shares of it.",
              zh: "经理已经放弃它，但基金手里还有它的股票。",
            })}
          </Text>
          <Text as="div" look="bodySmall" tone="muted" numeric>
            <SincePassText passed={passed} hasReturn />
          </Text>
        </div>
      )}
      <TodoBlock {...todo} today={state.today} />
      {entry === null ? (
        <Text as="p" tone="muted">
          {position === null
            ? t({
                en: "The manager has not written what it thinks of this stock.",
                zh: "经理还没有写对这只股票的看法。",
              })
            : t({
                en: "The manager has not written why it holds this stock.",
                zh: "经理还没有写为什么持有这只股票。",
              })}
        </Text>
      ) : (
        <List form="plain">
          <Voice
            who="manager"
            look="lead"
            path={stockPagePath(symbol, "reason")}
            source={
              <MetaLine
                facts={[
                  <CaseReasonTitle
                    key="title"
                    decision={entry.decision}
                    isHeld={isHeld}
                  />,
                  entry.confidence == null ? null : (
                    <SureText key="sure" confidence={entry.confidence} />
                  ),
                  entry.outcome == null ? null : (
                    <OutcomeBadge key="outcome" outcome={entry.outcome} />
                  ),
                ]}
              />
            }
          >
            {reason === null ? (
              <TeamText>{entry.conclusion ?? ""}</TeamText>
            ) : (
              <FirstSentence of={openingOf(reason)} />
            )}
          </Voice>
          {bearCase === null ? null : (
            <Voice
              who="bear"
              path={stockPagePath(symbol, "bear")}
              source={
                entry.bearAnswer == null
                  ? t({ en: "What the other side says", zh: "反方怎么说" })
                  : t({
                      en: "What the other side says, and the manager's answer",
                      zh: "反方怎么说，以及经理的回应",
                    })
              }
            >
              <Text as="span">
                <FirstSentence of={openingOf(bearCase)} lines={4} />
              </Text>
            </Voice>
          )}
          {signals === undefined ? null : (
            <NextCheckVoice
              group={signals}
              today={today}
              path={stockPagePath(symbol, "signals")}
            />
          )}
        </List>
      )}
      {views.length > 0 || questions.all > 0 || hasTrades || hasVersions ? (
        <List form="plain">
          {views.map((view) => (
            <LinkRow
              key={view}
              path={viewPagePath(view)}
              detail={
                <ViewTitle name={view} title={current?.viewTitles[view]} />
              }
            >
              {restsOn}
            </LinkRow>
          ))}
          <QuestionsRow
            counts={questions}
            path={stockPagePath(symbol, "questions")}
          />
          {!hasTrades ? null : (
            <LinkRow
              path={stockPagePath(symbol, "trades")}
              detail={
                position === null
                  ? (records.tradeLogLines === 1
                      ? t({ en: "1 entry", zh: "1 条" })
                      : t({ en: "{n} entries", zh: "{n} 条" })
                    ).replace("{n}", String(records.tradeLogLines))
                  : t({
                      en: "{n} shares, average cost {price}",
                      zh: "{n} 股，均价 {price}",
                    })
                      .replace("{n}", formatShares(position.quantity))
                      .replace("{price}", position.averageCostText)
              }
            >
              {t({ en: "Trades", zh: "买卖记录" })}
            </LinkRow>
          )}
          {!hasVersions ? null : (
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
      ) : null}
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
