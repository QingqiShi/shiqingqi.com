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
import { MeetingList } from "#src/fund/ui/meeting-list.tsx";
import { TradeLogList } from "#src/fund/ui/trade-log-list.tsx";
import { loadJournal } from "#src/fund/views/load-journal.ts";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Journal", zh: "日志" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/journal");
  const journal = await loadJournal(getFundDb());
  return (
    <NavigationStack
      label={t({ en: "Journal", zh: "日志" })}
      css={pageColumn.list}
    >
      <PageHeader
        size="sm"
        title={t({ en: "Journal", zh: "日志" })}
        description={t({
          en: "Every meeting with what was said in it, and the log of every order and what happened to it.",
          zh: "每次会议和会上说的话，以及每笔订单和它的结果。",
        })}
      />
      <Section
        level={2}
        look="heading"
        title={t({ en: "Meetings", zh: "会议" })}
      >
        {journal.meetings.length === 0 ? (
          <EmptyState
            icon={<NotebookIcon weight="bold" />}
            title={t({ en: "No meetings yet", zh: "还没有开过会" })}
            description={t({
              en: "The team meets on your computer before each trading day's open. This tab keeps the minutes of each and everything said at it.",
              zh: "团队在每个交易日开盘前于你的电脑上开会。每次会议的会议纪要和完整的发言记录都会留在这里。",
            })}
          />
        ) : (
          <MeetingList meetings={journal.meetings} />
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
              en: "Each order the team places, each fill or lapse, and each split or data correction goes into this log.",
              zh: "团队下的每笔订单、每次成交或到期、每次拆股和数据更正都会记在这里。",
            })}
          />
        ) : (
          <TradeLogList entries={journal.tradeLog} />
        )}
      </Section>
    </NavigationStack>
  );
}
