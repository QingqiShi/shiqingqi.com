import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getFundDb } from "#src/db/get-fund-db.ts";
import { fundBlobStore } from "#src/fund/blobs/fund-blob-store.ts";
import { THESIS_PATH } from "#src/fund/files/check-file-path.ts";
import { VersionedFile } from "#src/fund/ui/versioned-file.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadVersionedFile } from "#src/fund/views/load-versioned-file.ts";
import { versionParam } from "#src/fund/views/version-param.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Investment thesis", zh: "投资主线" }) };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, "/thesis/file");
  const version = versionParam((await searchParams).version);
  const db = getFundDb();
  const [thesis, agentNames] = await Promise.all([
    loadVersionedFile(db, fundBlobStore(), THESIS_PATH, version),
    loadAgentNames(db),
  ]);
  if (thesis === null) notFound();

  const seed = await loadTeamTextSeed(locale, { thesis });
  const marketView = t({ en: "Market view", zh: "市场观点" });
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={t({ en: "Investment thesis", zh: "投资主线" })}
        back={{ href: getLocalePath("/thesis", locale), label: marketView }}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={t({ en: "Investment thesis", zh: "投资主线" })}
          description={t({
            en: "How the portfolio follows from the views. The portfolio manager writes a new version when the views change.",
            zh: "组合如何从这些判断中得出。判断变了，基金经理会写新版本。",
          })}
        />
        <VersionedFile
          file={thesis}
          href={getLocalePath("/thesis/file", locale)}
          agentNames={agentNames}
        />
      </NavigationStack>
    </TeamTextSeed>
  );
}
