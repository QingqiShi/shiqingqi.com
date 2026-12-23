import * as stylex from "@stylexjs/stylex";
import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { a11y } from "@tuja/ui/primitives/a11y.stylex";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import { rhythm } from "@tuja/ui/tokens.stylex";
import type { Metadata } from "next";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { draftRow } from "#src/fund/drafts/draft-row.ts";
import { openPage, type DraftSearch } from "#src/fund/drafts/open-page.ts";
import { withDraftSummary } from "#src/fund/drafts/with-draft-summary.ts";
import { navClose } from "#src/fund/ledger/nav-close.ts";
import { isTradingDay } from "#src/fund/market/is-trading-day.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { DeskCallouts } from "#src/fund/ui/desk-callouts.tsx";
import { DeskWatcher } from "#src/fund/ui/desk-watcher.tsx";
import { FundHero, type HeroFund } from "#src/fund/ui/fund-hero.tsx";
import { HoldingsList } from "#src/fund/ui/holdings-list.tsx";
import { LivePrices } from "#src/fund/ui/live-prices.tsx";
import { ManagerNote } from "#src/fund/ui/manager-note.tsx";
import { TodoBlock } from "#src/fund/ui/todo-block.tsx";
import { chartPoints } from "#src/fund/views/chart-points.ts";
import { loadDeskStamp } from "#src/fund/views/load-desk-stamp.ts";
import { loadDesk } from "#src/fund/views/load-desk.ts";
import type { FundState } from "#src/fund/views/load-fund-state.ts";
import {
  closingOpening,
  closingTexts,
  loadOpenings,
} from "#src/fund/views/load-openings.ts";
import { positionViews } from "#src/fund/views/position-views.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Fund", zh: "基金" }) };
}

const WIDE = "@container (width >= 44rem)";

const styles = stylex.create({
  // On a phone the parts follow each other in the order of the document.
  page: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [WIDE]: "minmax(0, 2fr) minmax(16rem, 1fr)",
    },
    gridTemplateRows: { default: null, [WIDE]: "auto 1fr" },
    columnGap: rhythm.group,
    rowGap: rhythm.group,
  },
  side: {
    gridColumn: { default: null, [WIDE]: "2" },
    gridRow: { default: null, [WIDE]: "1 / span 2" },
  },
});

function heroFund(state: FundState): HeroFund | null {
  const { portfolio, deposit } = state;
  if (deposit === null) return null;
  return {
    nav: portfolio.nav,
    teamExpenses: state.teamExpenses,
    returnPct: state.returnPct,
    benchmarkPct: state.benchmarkReturnPct,
    close: navClose(portfolio.positions),
    startedOn: state.start?.date ?? null,
    points: chartPoints(state.history),
  };
}

export default async function Page({
  params,
  searchParams,
}: PageProps & { searchParams: Promise<DraftSearch> }) {
  const locale = validateLocale((await params).locale);
  const draft = await openPage(locale, "/", searchParams);
  const db = getFundDb();
  const [desk, stamp] = await Promise.all([
    loadDesk(db, { provider: marketProviderFor(devLocalDbDir()) }),
    loadDeskStamp(db, "fund"),
  ]);
  const {
    state,
    latestTeamSession: latest,
    startFailure: _failure,
    ...todo
  } = desk;
  const latestTeamSession =
    latest && withDraftSummary(latest, draftRow(draft, "summary"));
  const { seed, openingOf } = await loadOpenings(locale, {
    opened: closingTexts([latestTeamSession?.closing ?? null]),
    shown: todo,
  });
  const title = t({ en: "Fund", zh: "基金" });
  return (
    <TeamTextSeed translations={seed}>
      <LivePrices book={state.bookStamp} newestClose={state.newestClose}>
        <NavigationStack label={title} css={pageColumn.regular}>
          <h1 css={a11y.srOnly}>{title}</h1>
          <DeskWatcher page="fund" stamp={stamp} />
          <DeskCallouts desk={desk} locale={locale} />
          <div css={styles.page}>
            <FundHero fund={heroFund(state)} />
            <div css={[stack.group, styles.side]}>
              <TodoBlock {...todo} today={state.today} />
              <ManagerNote
                session={
                  latestTeamSession && {
                    id: latestTeamSession.id,
                    status: latestTeamSession.status,
                    openedAt: latestTeamSession.openedAt,
                    closing: closingOpening(
                      latestTeamSession.closing,
                      openingOf,
                    ),
                  }
                }
                today={state.today}
                missedToday={
                  latestTeamSession?.workedToday === false &&
                  isTradingDay(state.today)
                }
              />
            </div>
            <HoldingsList
              positions={positionViews(state).map(
                ({ symbol, name, weightPct, pnlPct }) => ({
                  symbol,
                  name,
                  weightPct,
                  pnlPct,
                }),
              )}
            />
          </div>
        </NavigationStack>
      </LivePrices>
    </TeamTextSeed>
  );
}
