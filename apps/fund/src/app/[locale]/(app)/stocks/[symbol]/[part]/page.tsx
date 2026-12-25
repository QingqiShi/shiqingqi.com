import { t } from "@tuja/i18n";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { openPage } from "#src/auth/open-page.ts";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { navClose } from "#src/fund/ledger/nav-close.ts";
import { caseReasonTexts } from "#src/fund/ui/case-reason-texts.ts";
import {
  CaseAgainst,
  CaseReason,
  ConditionList,
  SignalGroups,
  SignalsTitle,
} from "#src/fund/ui/case-reason.tsx";
import {
  caseSignals,
  type CaseSignalGroup,
} from "#src/fund/ui/case-signals.ts";
import { CaseValuation } from "#src/fund/ui/case-valuation.tsx";
import { CaseVersion } from "#src/fund/ui/case-version.tsx";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { LivePrices } from "#src/fund/ui/live-prices.tsx";
import { PositionFigures } from "#src/fund/ui/position-figures.tsx";
import { QuestionList } from "#src/fund/ui/question-list.tsx";
import { OutcomeBadge } from "#src/fund/ui/scenario-stats.tsx";
import { ShowOlderButton } from "#src/fund/ui/show-older-button.tsx";
import { stockPagePath } from "#src/fund/ui/stock-page-path.ts";
import { Today } from "#src/fund/ui/today.tsx";
import { TradeLogList } from "#src/fund/ui/trade-log-list.tsx";
import { WrittenText } from "#src/fund/ui/written-text.tsx";
import { loadFundNow, type FundNow } from "#src/fund/views/load-fund-state.ts";
import {
  loadQuestionsPage,
  questionTexts,
} from "#src/fund/views/load-questions-page.ts";
import {
  loadStockReason,
  loadStockVersions,
  loadWrittenCase,
  stockSymbol,
} from "#src/fund/views/load-stock-case.ts";
import { loadTradeLog } from "#src/fund/views/load-trade-log.ts";
import { marketToday } from "#src/fund/views/market-today.ts";
import { positionViews } from "#src/fund/views/position-views.ts";
import { nextShownCount, shownCount } from "#src/fund/views/shown-count.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

interface Props {
  params: Promise<{ locale: string; symbol: string; part: string }>;
  searchParams: Promise<{ show?: string | string[] }>;
}

const PARTS = [
  "reason",
  "signals",
  "bear",
  "trades",
  "versions",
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
    reason: t({ en: "The full reason", zh: "完整理由" }),
    signals: t({ en: "What would change our mind", zh: "什么会改变看法" }),
    bear: t({ en: "What the other side says", zh: "反方怎么说" }),
    trades: t({ en: "Trades", zh: "买卖记录" }),
    versions: t({ en: "How the reason changed", zh: "历次版本" }),
    questions: t({ en: "Open questions", zh: "待查问题" }),
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, symbol, part } = await params;
  validateLocale(locale);
  return {
    title: `${stockSymbol(decodeURIComponent(symbol))} · ${partTitles()[partOf(part)]}`,
  };
}

interface LoadedPart {
  title?: ReactNode;
  description?: ReactNode;
  content: ReactNode;
  /** The texts of the team in it. */
  texts: unknown;
  /** Set when the part shows figures at a price, which are at the latest prices while the fund holds the stock. */
  fund?: FundNow;
}

function signalTexts(groups: readonly CaseSignalGroup[]) {
  return groups.map(({ items }) => items);
}

/** Why the fund decided as it did, with the manager's prices. */
async function reasonPart(
  symbol: string,
  now: Date,
): Promise<LoadedPart | null> {
  const current = await loadStockReason(getFundDb(), symbol, {
    today: marketToday(now),
  });
  if (current === null) return null;
  const { entry, scenarios } = current;
  return {
    description: (
      <MetaLine
        facts={[
          <WrittenText
            key="written"
            writtenAt={entry.writtenAt}
            confidence={entry.confidence ?? null}
          />,
          entry.outcome == null ? null : (
            <OutcomeBadge key="outcome" outcome={entry.outcome} />
          ),
        ]}
      />
    ),
    content: (
      <>
        <CaseReason entry={entry} />
        {scenarios === null ? null : (
          <CaseValuation
            scenarios={scenarios}
            confidence={entry.confidence}
            expected={entry.expectedReturn}
          />
        )}
      </>
    ),
    texts: caseReasonTexts(entry),
  };
}

/** One part of the current version of a case as it was written; null when the case has no such part. */
async function casePart(
  part: "signals" | "bear",
  symbol: string,
): Promise<LoadedPart | null> {
  const entry = await loadWrittenCase(getFundDb(), symbol);
  if (entry === null) return null;
  if (part === "bear") {
    return entry.bearCase == null
      ? null
      : {
          content: (
            <CaseAgainst against={entry.bearCase} answer={entry.bearAnswer} />
          ),
          texts: [entry.bearCase, entry.bearAnswer],
        };
  }
  const groups = caseSignals(entry);
  const texts = signalTexts(groups);
  if (groups.length === 0) return null;
  return groups.length === 1
    ? {
        title: <SignalsTitle kind={groups[0].kind} />,
        content: <ConditionList items={groups[0].items} />,
        texts,
      }
    : { content: <SignalGroups groups={groups} />, texts };
}

/** What the fund holds of the stock, and every line of its trade log. */
async function tradesPart(
  symbol: string,
  now: Date,
  limit: number,
): Promise<LoadedPart | null> {
  const db = getFundDb();
  const [{ entries, hasMore }, fund] = await Promise.all([
    loadTradeLog(db, { symbol, limit }),
    loadFundNow(db, { today: marketToday(now) }),
  ]);
  const position = positionViews(fund).find((held) => held.symbol === symbol);
  return entries.length === 0 && position === undefined
    ? null
    : {
        content: (
          <>
            {position === undefined ? null : (
              <PositionFigures
                position={position}
                close={navClose(fund.portfolio.positions)}
                startClose={fund.start?.baseDate ?? null}
              />
            )}
            {entries.length === 0 ? null : (
              <TradeLogList entries={entries} isOneStock />
            )}
            {hasMore ? <ShowOlderButton show={nextShownCount(limit)} /> : null}
          </>
        ),
        texts: entries,
        fund,
      };
}

async function versionsPart(
  symbol: string,
  now: Date,
): Promise<LoadedPart | null> {
  const { versions, viewTitles } = await loadStockVersions(
    getFundDb(),
    symbol,
    { today: marketToday(now) },
  );
  return versions.length === 0
    ? null
    : {
        content: (
          <div css={stack.item}>
            {versions.map((entry, index) => (
              <CaseVersion
                key={entry.id}
                entry={entry}
                expected={entry.expectedReturn}
                viewTitles={viewTitles}
                isOpen={index === 0}
              />
            ))}
          </div>
        ),
        texts: [
          viewTitles,
          versions.map((entry) => [
            entry.conclusion,
            caseReasonTexts(entry),
            signalTexts(caseSignals(entry)),
            entry.bearCase,
            entry.bearAnswer,
            entry.views?.map(keyWords),
          ]),
        ],
      };
}

async function questionsPart(symbol: string): Promise<LoadedPart | null> {
  const questions = await loadQuestionsPage(getFundDb(), { symbol });
  return questions.open.length + questions.closed.length === 0
    ? null
    : {
        content: <QuestionList questions={questions} hasSubject={false} />,
        texts: questionTexts(questions),
      };
}

/** A part of the stock's page, with `lines` lines of its trades; null when the stock has no such part. */
async function loadPart(
  part: Part,
  symbol: string,
  now: Date,
  lines: number,
): Promise<LoadedPart | null> {
  if (part === "trades") return tradesPart(symbol, now, lines);
  if (part === "versions") return versionsPart(symbol, now);
  if (part === "questions") return questionsPart(symbol);
  if (part === "reason") return reasonPart(symbol, now);
  return casePart(part, symbol);
}

export default async function Page({ params, searchParams }: Props) {
  const { locale: rawLocale, symbol: rawSymbol, part: rawPart } = await params;
  const locale = validateLocale(rawLocale);
  const symbol = stockSymbol(decodeURIComponent(rawSymbol));
  const part = partOf(rawPart);
  // The trade log has texts of the former team, which no agent sees.
  const open = part === "trades" ? requirePageSession : openPage;
  await open(locale, stockPagePath(symbol, part));
  const now = new Date();
  const loaded = await loadPart(
    part,
    symbol,
    now,
    shownCount((await searchParams).show),
  );
  if (loaded === null) notFound();
  const seed = await loadTeamTextSeed(locale, loaded.texts);
  const title = partTitles()[part];
  const { fund } = loaded;
  const isHeld =
    fund?.portfolio.positions.some((held) => held.symbol === symbol) ?? false;
  const page = (
    <PageStack label={`${symbol}, ${title}`} css={pageColumn.settings}>
      <PageHeader
        title={loaded.title ?? title}
        description={loaded.description}
      />
      {loaded.content}
    </PageStack>
  );
  return (
    <TeamTextSeed translations={seed}>
      <Today date={marketToday(now)}>
        {fund !== undefined && isHeld ? (
          <LivePrices book={fund.bookStamp} newestClose={fund.newestClose}>
            {page}
          </LivePrices>
        ) : (
          page
        )}
      </Today>
    </TeamTextSeed>
  );
}
