import { t } from "@tuja/i18n";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { MetaLine } from "@tuja/ui/components/meta-line";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import type { CaseRecord } from "#src/fund/decisions/case-record.ts";
import { caseReasonTexts } from "#src/fund/ui/case-reason-text.ts";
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
import { CaseVersion } from "#src/fund/ui/case-version.tsx";
import { keyWords } from "#src/fund/ui/key-words.ts";
import { OutcomeBadge } from "#src/fund/ui/scenario-stats.tsx";
import { ShowOlderButton } from "#src/fund/ui/show-older-button.tsx";
import { stockPagePath } from "#src/fund/ui/stock-page-path.ts";
import { TradeLogList } from "#src/fund/ui/trade-log-list.tsx";
import { WrittenText } from "#src/fund/ui/written-text.tsx";
import {
  loadStockVersions,
  loadWrittenCase,
  stockSymbol,
} from "#src/fund/views/load-stock-case.ts";
import { loadTradeLog } from "#src/fund/views/load-trade-log.ts";
import { nextShownCount, shownCount } from "#src/fund/views/shown-count.ts";
import { PageStack } from "#src/shell/page-stack.tsx";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

interface Props {
  params: Promise<{ locale: string; symbol: string; part: string }>;
  searchParams: Promise<{ show?: string | string[] }>;
}

const PARTS = ["reason", "signals", "bear", "trades", "versions"] as const;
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
}

function signalTexts(groups: readonly CaseSignalGroup[]) {
  return groups.map(({ items }) => items);
}

/** One part of the current version of a case; null when the case has no such part. */
function casePart(
  part: "reason" | "signals" | "bear",
  entry: CaseRecord,
): LoadedPart | null {
  if (part === "reason") {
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
      content: <CaseReason entry={entry} />,
      texts: caseReasonTexts(entry),
    };
  }
  if (part === "bear") {
    return entry.bearCase == null
      ? null
      : {
          content: (
            <CaseAgainst
              hasTitle={false}
              against={entry.bearCase}
              answer={entry.bearAnswer}
            />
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

async function tradesPart(
  symbol: string,
  limit: number,
): Promise<LoadedPart | null> {
  const { entries, hasMore } = await loadTradeLog(getFundDb(), {
    symbol,
    limit,
  });
  return entries.length === 0
    ? null
    : {
        content: (
          <>
            <TradeLogList entries={entries} isOneStock />
            {hasMore ? <ShowOlderButton show={nextShownCount(limit)} /> : null}
          </>
        ),
        texts: entries,
      };
}

async function versionsPart(symbol: string): Promise<LoadedPart | null> {
  const { versions, viewTitles } = await loadStockVersions(getFundDb(), symbol);
  return versions.length === 0
    ? null
    : {
        content: (
          <div css={stack.item}>
            {versions.map((entry, index) => (
              <CaseVersion
                key={entry.id}
                entry={entry}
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

/** A part of the stock's page, with `lines` lines of its trades; null when the stock has no such part. */
async function loadPart(
  part: Part,
  symbol: string,
  lines: number,
): Promise<LoadedPart | null> {
  if (part === "trades") return tradesPart(symbol, lines);
  if (part === "versions") return versionsPart(symbol);
  const entry = await loadWrittenCase(getFundDb(), symbol);
  return entry === null ? null : casePart(part, entry);
}

export default async function Page({ params, searchParams }: Props) {
  const { locale: rawLocale, symbol: rawSymbol, part: rawPart } = await params;
  const locale = validateLocale(rawLocale);
  const symbol = stockSymbol(decodeURIComponent(rawSymbol));
  const part = partOf(rawPart);
  await requirePageSession(locale, stockPagePath(symbol, part));
  const loaded = await loadPart(
    part,
    symbol,
    shownCount((await searchParams).show),
  );
  if (loaded === null) notFound();
  const seed = await loadTeamTextSeed(locale, loaded.texts);
  const title = partTitles()[part];
  return (
    <TeamTextSeed translations={seed}>
      <PageStack label={`${symbol}, ${title}`} css={pageColumn.settings}>
        <PageHeader
          title={loaded.title ?? title}
          description={loaded.description}
        />
        {loaded.content}
      </PageStack>
    </TeamTextSeed>
  );
}
