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
import { VersionedFile } from "#src/fund/ui/versioned-file.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadVersionedFile } from "#src/fund/views/load-versioned-file.ts";
import { versionParam } from "#src/fund/views/version-param.ts";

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
  const [thesis, agentNames, files] = await Promise.all([
    loadVersionedFile(db, fundBlobStore(), THESIS_PATH, version),
    loadAgentNames(db),
    listFiles(db),
  ]);
  if (thesis === null && version !== undefined) notFound();
  const otherFiles = files.filter(
    (file) => file.path !== THESIS_PATH && file.path !== RISK_POLICY_PATH,
  ).length;

  return (
    <NavigationStack
      label={t({ en: "Market view", zh: "市场观点" })}
      css={pageColumn.list}
    >
      <PageHeader
        size="sm"
        title={t({ en: "Market view", zh: "市场观点" })}
        description={t({
          en: "The portfolio manager's own view of the market: the evidence behind it, the strategy that follows from it, and what would change it. It does not argue for any one stock; each stock's case is in its investment memo, among the team's files. The portfolio manager writes a new version when the evidence changes.",
          zh: "基金经理自己对市场的判断：依据是什么、由此定下什么策略、什么情况会让它改变看法。这里不是某只股票的买入理由：每只股票的理由写在它的投资备忘录里，在团队的文件中。证据变了，基金经理会写新版本。",
        })}
      />
      {thesis === null ? (
        <EmptyState
          icon={<LightbulbIcon weight="bold" />}
          title={t({ en: "No market view yet", zh: "还没有市场观点" })}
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
  );
}
