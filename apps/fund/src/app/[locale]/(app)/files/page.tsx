import { FilesIcon } from "@phosphor-icons/react/dist/ssr/Files";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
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
import { FileTree } from "#src/fund/ui/file-tree.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadFilesPage } from "#src/fund/views/load-file-folder.ts";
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
  const [{ current, former, reasons }, agentNames] = await Promise.all([
    loadFilesPage(db),
    loadAgentNames(db),
  ]);
  const oneFile = t({ en: "1 file", zh: "1 个文件" });
  const manyFiles = t({ en: "{n} files", zh: "{n} 个文件" });
  const countText = (n: number) =>
    n === 1
      ? oneFile
      : manyFiles.replace("{n}", new Intl.NumberFormat(locale).format(n));

  const seed = await loadTeamTextSeed(locale, reasons);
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
        {current.count + former.count === 0 ? (
          <EmptyState
            icon={<FilesIcon weight="bold" />}
            title={t({ en: "No files yet", zh: "还没有文件" })}
            description={t({
              en: "The team writes files as it works, and this page lists them.",
              zh: "团队会在工作时写文件，写好后会显示在这里。",
            })}
          />
        ) : (
          <>
            <Section
              title={t({ en: "Current team", zh: "当前团队" })}
              description={
                current.count === 0
                  ? t({
                      en: "No files yet. The team writes files as it works.",
                      zh: "还没有文件。团队会在工作时写文件。",
                    })
                  : countText(current.count)
              }
            >
              {current.count === 0 ? null : (
                <FileTree
                  team="current"
                  root={current.root}
                  agentNames={agentNames}
                />
              )}
            </Section>
            {former.count === 0 ? null : (
              <Section
                title={t({ en: "Former team", zh: "前一个团队" })}
                description={countText(former.count)}
              >
                <FileTree
                  team="former"
                  root={former.root}
                  agentNames={agentNames}
                />
              </Section>
            )}
          </>
        )}
      </NavigationStack>
    </TeamTextSeed>
  );
}
