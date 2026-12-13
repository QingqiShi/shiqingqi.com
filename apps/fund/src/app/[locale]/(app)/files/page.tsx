import { FilesIcon } from "@phosphor-icons/react/dist/ssr/Files";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import {
  RISK_POLICY_PATH,
  THESIS_PATH,
} from "#src/fund/files/check-file-path.ts";
import { listFiles } from "#src/fund/files/list-files.ts";
import { exchangeDate } from "#src/fund/market/exchange-date.ts";
import { MARKET_TIME_ZONE } from "#src/fund/trading-terms.ts";
import { FileList } from "#src/fund/ui/file-list.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Files", zh: "文件" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/files");
  const db = getFundDb();
  const [files, agentNames] = await Promise.all([
    listFiles(db),
    loadAgentNames(db),
  ]);
  const others = files
    .filter(
      (file) => file.path !== THESIS_PATH && file.path !== RISK_POLICY_PATH,
    )
    .map((file) => ({
      path: file.path,
      version: file.version,
      deleted: file.deleted,
      reason: file.reason,
      author: file.author,
      authorAmong: file.authorAmong ?? [],
      restoredFrom: file.restoredFrom,
      writtenOn: exchangeDate(file.createdAt, MARKET_TIME_ZONE),
      archived: file.archived,
    }));

  const seed = await loadTeamTextSeed(locale, files);
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={t({ en: "Files", zh: "文件" })}
        back={{
          href: getLocalePath("/thesis", locale),
          label: t({ en: "Market view", zh: "市场观点" }),
        }}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={t({ en: "The team's files", zh: "团队的文件" })}
          description={t({
            en: "The files the team keeps between sessions: research, notes, and anything else it chose to save. Every version is kept, with who wrote it and when. The former team's files are kept for you, and the portfolio manager cannot read them. The market view and the risk policy have pages of their own.",
            zh: "团队在每次工作之间的记忆：研究档案、笔记，以及它选择保存的任何东西。每一版都会保留，并注明是谁、在什么时候写的。前一个团队的文件为你保留着，基金经理读不到它们。市场观点和风险政策各有自己的页面。",
          })}
        />
        {others.length === 0 ? (
          <EmptyState
            icon={<FilesIcon weight="bold" />}
            title={t({ en: "No files yet", zh: "还没有文件" })}
            description={t({
              en: "The team writes files as it works, and this page lists them.",
              zh: "团队会在工作时写文件，写好后会显示在这里。",
            })}
          />
        ) : (
          <FileList files={others} agentNames={agentNames} />
        )}
      </NavigationStack>
    </TeamTextSeed>
  );
}
