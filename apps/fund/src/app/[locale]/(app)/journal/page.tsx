import { ListChecksIcon } from "@phosphor-icons/react/dist/ssr/ListChecks";
import { NotebookIcon } from "@phosphor-icons/react/dist/ssr/Notebook";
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
import { TeamSessionList } from "#src/fund/ui/team-session-list.tsx";
import { TradeLogList } from "#src/fund/ui/trade-log-list.tsx";
import { loadJournal } from "#src/fund/views/load-journal.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Journal", zh: "日志" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/journal");
  const journal = await loadJournal(getFundDb());
  const seed = await loadTeamTextSeed(locale, journal);
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={t({ en: "Journal", zh: "日志" })}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={t({ en: "Journal", zh: "日志" })}
          description={t({
            en: "Each team session and what came of it, and the trade log: every order and what happened to it.",
            zh: "团队每次工作做了什么，以及每笔订单和它的结果。",
          })}
        />
        <Section
          level={2}
          look="heading"
          title={t({ en: "Sessions", zh: "工作记录" })}
          description={t({
            en: "Newest first, each with the New York time it began.",
            zh: "最新的在前，时间为开始时的美东时间。",
          })}
        >
          {journal.teamSessions.length === 0 ? (
            <EmptyState
              icon={<NotebookIcon weight="bold" />}
              title={t({ en: "No sessions yet", zh: "还没有开过工" })}
              description={t({
                en: "The team works on your computer. This tab keeps a record of each session: what the portfolio manager wrote and the orders it placed.",
                zh: "团队在你的电脑上工作。每次工作的记录都会留在这里：基金经理写了什么、下了哪些订单。",
              })}
            />
          ) : (
            <TeamSessionList teamSessions={journal.teamSessions} />
          )}
        </Section>
        <Section
          level={2}
          look="heading"
          title={t({ en: "Trade log", zh: "交易记录" })}
          description={t({
            en: "Newest first.",
            zh: "最新的在前。",
          })}
        >
          {journal.tradeLog.length === 0 ? (
            <EmptyState
              icon={<ListChecksIcon weight="bold" />}
              title={t({ en: "Nothing logged yet", zh: "还没有记录" })}
              description={t({
                en: "The trade log lists each order the team places, each fill or expiry, and each split or data correction.",
                zh: "团队下的每笔订单、每次成交或到期、每次拆股和数据更正都会记在这里。",
              })}
            />
          ) : (
            <TradeLogList entries={journal.tradeLog} />
          )}
        </Section>
      </NavigationStack>
    </TeamTextSeed>
  );
}
