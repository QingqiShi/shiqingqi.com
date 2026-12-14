import { ScalesIcon } from "@phosphor-icons/react/dist/ssr/Scales";
import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  devLocalDbDir,
  marketProviderFor,
} from "#src/fund/market/market-provider-for.ts";
import { CaseList, CashViewCard } from "#src/fund/ui/case-list.tsx";
import { formatPercent } from "#src/fund/ui/format-percent.ts";
import { IdealPortfolioSource } from "#src/fund/ui/ideal-portfolio-source.tsx";
import {
  type CurrentCaseView,
  loadCasesPage,
} from "#src/fund/views/load-cases-page.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Cases", zh: "投资论点" }) };
}

/** What the passed-on stocks are, with the base yearly returns of the owned stocks to compare them with. */
function PassedDescription({ own }: { own: readonly CurrentCaseView[] }) {
  const bases = own.flatMap((entry) =>
    entry.scenarios.base.annualisedReturnPct === null
      ? []
      : [entry.scenarios.base.annualisedReturnPct],
  );
  if (bases.length === 0) {
    return t({
      en: "Stocks the fund passed on, each with its base case as a yearly return, and how it has moved since against the S&P 500.",
      zh: "基金放弃的股票：各自基准情形的年化回报，以及放弃以来的涨跌与标普 500 的对比。",
    });
  }
  const [low, high] = [Math.min(...bases), Math.max(...bases)].map((pct) =>
    formatPercent(pct, { signed: true }),
  );
  const range =
    low === high
      ? low
      : t({ en: "{low} to {high}", zh: "{low} 到 {high}" })
          .replace("{low}", low)
          .replace("{high}", high);
  return t({
    en: "Stocks the fund passed on, each with its base case as a yearly return. The stocks the fund owns offer {range} a year.",
    zh: "基金放弃的股票，以及各自基准情形的年化回报。作为对比，持有的股票是年化 {range}。",
  }).replace("{range}", range);
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/cases");
  const page = await loadCasesPage(getFundDb(), {
    provider: marketProviderFor(devLocalDbDir()),
    now: new Date(),
  });
  const empty =
    page.own.length === 0 && page.watch.length === 0 && page.pass.length === 0;

  const seed = await loadTeamTextSeed(locale, page);
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={t({ en: "Cases", zh: "投资论点" })}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={t({ en: "Cases", zh: "投资论点" })}
          description={t({
            en: "The portfolio manager's case on each stock it has looked at seriously. Open a stock for the whole case.",
            zh: "基金经理认真研究过的每只股票的投资论点。点开一只股票可看完整论点。",
          })}
        />
        {page.cashView === null ? null : (
          <Section
            level={2}
            look="heading"
            title={t({ en: "Why the fund holds cash", zh: "为什么持有现金" })}
            description={t({
              en: "The portfolio manager's latest view of the market, written when cash is kept.",
              zh: "基金经理保留现金时写下的最新市场判断。",
            })}
          >
            <CashViewCard view={page.cashView} />
          </Section>
        )}
        {empty ? (
          <EmptyState
            icon={<ScalesIcon weight="bold" />}
            title={t({ en: "No cases yet", zh: "还没有投资论点" })}
            description={t({
              en: "The portfolio manager writes a case for each stock it looks at seriously. Every version is kept.",
              zh: "基金经理每认真研究一只股票，就写一份论点。每一版都会留下。",
            })}
          />
        ) : (
          <>
            <Section
              level={2}
              look="heading"
              title={t({ en: "Own", zh: "持有" })}
              description={
                page.ideal === null ? (
                  t({
                    en: "Stocks the fund owns or means to own, with the share of the fund in each.",
                    zh: "基金持有或打算持有的股票，以及各自的仓位。",
                  })
                ) : (
                  <IdealPortfolioSource
                    ideal={page.ideal}
                    template={t({
                      en: "Stocks the fund owns or means to own. Each target is the stock's share of the fund in the ideal portfolio of {date}.",
                      zh: "基金持有或打算持有的股票。目标是{date}理想组合给每只股票的仓位。",
                    })}
                  />
                )
              }
            >
              {page.own.length === 0 ? (
                <EmptyState
                  title={t({ en: "None", zh: "暂无" })}
                  description={t({
                    en: "No case says to own a stock now.",
                    zh: "目前没有论点主张持有某只股票。",
                  })}
                />
              ) : (
                <CaseList cases={page.own} hasIdeal={page.ideal !== null} />
              )}
            </Section>
            <Section
              level={2}
              look="heading"
              title={t({ en: "Watch", zh: "关注" })}
              description={t({
                en: "Stocks the portfolio manager would buy at a better price or after the next piece of evidence.",
                zh: "价格更好或有新证据时，基金经理会考虑买入的股票。",
              })}
            >
              {page.watch.length === 0 ? (
                <EmptyState
                  title={t({ en: "None", zh: "暂无" })}
                  description={t({
                    en: "No stock is on watch.",
                    zh: "目前没有关注的股票。",
                  })}
                />
              ) : (
                <CaseList cases={page.watch} hasIdeal={page.ideal !== null} />
              )}
            </Section>
            <Section
              level={2}
              look="heading"
              title={t({ en: "Passed", zh: "已放弃" })}
              description={<PassedDescription own={page.own} />}
            >
              {page.pass.length === 0 ? (
                <EmptyState
                  title={t({ en: "None", zh: "暂无" })}
                  description={t({
                    en: "The fund has not passed on a stock yet.",
                    zh: "基金还没有放弃过股票。",
                  })}
                />
              ) : (
                <CaseList cases={page.pass} hasIdeal={page.ideal !== null} />
              )}
            </Section>
          </>
        )}
      </NavigationStack>
    </TeamTextSeed>
  );
}
