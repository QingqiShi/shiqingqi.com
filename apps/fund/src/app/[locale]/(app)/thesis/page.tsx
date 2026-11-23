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
import {
  RISK_POLICY_PATH,
  THESIS_PATH,
} from "#src/fund/files/check-file-path.ts";
import { listFiles } from "#src/fund/files/list-files.ts";
import { VersionedFile } from "#src/fund/ui/versioned-file.tsx";
import { loadSeatNames } from "#src/fund/views/load-seat-names.ts";
import { loadVersionedFile } from "#src/fund/views/load-versioned-file.ts";
import { versionParam } from "#src/fund/views/version-param.ts";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Thesis", zh: "投资逻辑" }) };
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
  const [thesis, seatNames, files] = await Promise.all([
    loadVersionedFile(db, THESIS_PATH, version),
    loadSeatNames(db),
    listFiles(db),
  ]);
  if (thesis === null && version !== undefined) notFound();
  const otherFiles = files.filter(
    (file) => file.path !== THESIS_PATH && file.path !== RISK_POLICY_PATH,
  ).length;

  return (
    <NavigationStack
      label={t({ en: "Thesis", zh: "投资逻辑" })}
      css={pageColumn.list}
    >
      <PageHeader
        size="sm"
        title={t({ en: "Thesis", zh: "投资逻辑" })}
        description={t({
          en: "The fund's long-term view: what it looks for and why. The portfolio manager checks it at every meeting and writes a new version only when the evidence changes.",
          zh: "基金的长期看法：找什么样的机会、为什么。基金经理每次开会都会检验它，只有证据变了才写新版本。",
        })}
      />
      {thesis === null ? (
        <EmptyState
          icon={<LightbulbIcon weight="bold" />}
          title={t({ en: "No thesis yet", zh: "还没有投资逻辑" })}
          description={t({
            en: "The portfolio manager writes it at the first meeting. Every later version is kept.",
            zh: "基金经理会在第一次会议时写下它。之后的每一版都会留在这里。",
          })}
        />
      ) : (
        <VersionedFile
          file={thesis}
          href={getLocalePath("/thesis", locale)}
          seatNames={seatNames}
        />
      )}
      <Section
        level={2}
        look="heading"
        title={t({ en: "The team's files", zh: "团队的文件" })}
        description={
          otherFiles === 0
            ? t({
                en: "Research and notes the team keeps between meetings. There are none yet.",
                zh: "团队在会议之间保存的研究档案和笔记。目前还没有。",
              })
            : t({
                en: "Research and notes the team keeps between meetings: {n} files.",
                zh: "团队在会议之间保存的研究档案和笔记，共 {n} 个文件。",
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
