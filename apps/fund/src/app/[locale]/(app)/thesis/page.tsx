import { FilesIcon } from "@phosphor-icons/react/dist/ssr/Files";
import { LightbulbIcon } from "@phosphor-icons/react/dist/ssr/Lightbulb";
import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { Button } from "@tuja/ui/components/button";
import { EmptyState } from "@tuja/ui/components/empty-state";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import {
  RISK_POLICY_PATH,
  THESIS_PATH,
} from "#src/fund/files/check-file-path.ts";
import { listFiles } from "#src/fund/files/list-files.ts";
import { DroppedViews } from "#src/fund/ui/dropped-views.tsx";
import { HeldView } from "#src/fund/ui/held-view.tsx";
import { VersionedFile } from "#src/fund/ui/versioned-file.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadVersionedFile } from "#src/fund/views/load-versioned-file.ts";
import { loadViewsPage } from "#src/fund/views/load-views-page.ts";
import { versionParam } from "#src/fund/views/version-param.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Market view", zh: "市场观点" }) };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/thesis");
  const version = versionParam((await searchParams).version);
  const db = getFundDb();
  const [thesis, agentNames, files, views] = await Promise.all([
    loadVersionedFile(db, fundBlobStore(), THESIS_PATH, version),
    loadAgentNames(db),
    listFiles(db),
    loadViewsPage(db),
  ]);
  if (thesis === null && version !== undefined) notFound();
  const otherFiles = files.filter(
    (file) => file.path !== THESIS_PATH && file.path !== RISK_POLICY_PATH,
  ).length;

  const seed = await loadTeamTextSeed(locale, { thesis, files, views });
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={t({ en: "Market view", zh: "市场观点" })}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={t({ en: "Market view", zh: "市场观点" })}
          description={t({
            en: "The portfolio manager's views: how businesses and industries will change over the coming years, and so which of them win. Each is a chain of cause and effect, with what would show it wrong. Below them is the investment thesis that follows from the views. Each stock's case is on the Cases page.",
            zh: "基金经理的结构性判断：未来几年业务和行业会怎样变化、谁会因此胜出。每条判断都是一条因果链，并写明什么会证明它错了。下面是由这些判断得出的投资主线。每只股票的理由在“投资论点”页。",
          })}
        />
        {views.held.length === 0 && views.dropped.length === 0 ? (
          <EmptyState
            icon={<LightbulbIcon weight="bold" />}
            title={t({ en: "No views yet", zh: "还没有结构性判断" })}
            description={t({
              en: "The portfolio manager writes them. Every version is kept.",
              zh: "由基金经理撰写。每一版都会保留。",
            })}
          />
        ) : null}
        {views.held.map((view) => (
          <HeldView key={view.id} view={view} />
        ))}
        {views.dropped.length === 0 ? null : (
          <DroppedViews views={views.dropped} />
        )}
        <Section
          level={2}
          look="heading"
          title={t({ en: "Investment thesis", zh: "投资主线" })}
          description={t({
            en: "How the portfolio follows from the views. The portfolio manager writes a new version when the views change.",
            zh: "组合如何从这些判断中得出。判断变了，基金经理会写新版本。",
          })}
        >
          {thesis === null ? (
            <EmptyState
              icon={<FilesIcon weight="bold" />}
              title={t({ en: "No thesis yet", zh: "还没有投资主线" })}
              description={t({
                en: "The portfolio manager writes it. Every version is kept.",
                zh: "由基金经理撰写。每一版都会留在这里。",
              })}
            />
          ) : (
            <VersionedFile
              file={thesis}
              href={getLocalePath("/thesis", locale)}
              agentNames={agentNames}
            />
          )}
        </Section>
        <Section
          level={2}
          look="heading"
          title={t({ en: "The team's files", zh: "团队的文件" })}
          description={
            otherFiles === 0
              ? t({
                  en: "Research and notes the team keeps between sessions. There are none yet.",
                  zh: "团队在每次工作之间保存的研究档案和笔记。目前还没有。",
                })
              : t({
                  en: "Research and notes the team keeps between sessions: {n} files.",
                  zh: "团队在每次工作之间保存的研究档案和笔记，共 {n} 个文件。",
                }).replace("{n}", String(otherFiles))
          }
        >
          <div>
            <Button
              href={getLocalePath("/files", locale)}
              look="outline"
              size="sm"
              icon={<FilesIcon weight="bold" />}
            >
              {t({ en: "Open the files", zh: "打开文件" })}
            </Button>
          </div>
        </Section>
      </NavigationStack>
    </TeamTextSeed>
  );
}
