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
import { loadCasesPage } from "#src/fund/views/load-cases-page.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Cases", zh: "投资论点" }) };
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
            en: "The portfolio manager's case on each stock it has looked at seriously: what the market believes, why the market is wrong, and what will show who is right. Stocks the fund passed on keep their case, and their prices are tracked.",
            zh: "基金经理认真研究过的每只股票的投资论点：市场怎么看、市场错在哪里、什么事件会证明谁对。放弃的股票也保留论点，并继续跟踪价格。",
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
              description={t({
                en: "Stocks the fund owns or means to own, with the share of the fund in each.",
                zh: "基金持有或打算持有的股票，以及各自的仓位。",
              })}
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
                <CaseList cases={page.own} />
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
                <CaseList cases={page.watch} />
              )}
            </Section>
            <Section
              level={2}
              look="heading"
              title={t({ en: "Passed", zh: "已放弃" })}
              description={t({
                en: "Stocks the fund passed on, with how each has moved since against the S&P 500.",
                zh: "基金放弃的股票，以及放弃以来各自的涨跌与标普 500 的对比。",
              })}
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
                <CaseList cases={page.pass} />
              )}
            </Section>
          </>
        )}
      </NavigationStack>
    </TeamTextSeed>
  );
}
