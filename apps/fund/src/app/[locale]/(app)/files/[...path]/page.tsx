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
import { filePagePath } from "#src/fund/ui/file-page-path.ts";
import { VersionedFile } from "#src/fund/ui/versioned-file.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadVersionedFile } from "#src/fund/views/load-versioned-file.ts";
import { versionParam } from "#src/fund/views/version-param.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

function pathOf(parts: readonly string[]): string {
  return parts.map(decoded).join("/");
}

export async function generateMetadata(props: {
  params: Promise<{ locale: string; path: string[] }>;
}): Promise<Metadata> {
  const { locale, path } = await props.params;
  validateLocale(locale);
  return { title: pathOf(path) };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; path: string[] }>;
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const { locale: rawLocale, path: parts } = await params;
  const locale = validateLocale(rawLocale);
  const path = pathOf(parts);
  const href = filePagePath(path);
  await requirePageSession(locale, href);
  const version = versionParam((await searchParams).version);
  const db = getFundDb();
  const [file, agentNames] = await Promise.all([
    loadVersionedFile(db, fundBlobStore(), path, version),
    loadAgentNames(db),
  ]);
  if (file === null) notFound();

  const seed = await loadTeamTextSeed(locale, file);
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={path}
        back={{
          href: getLocalePath("/files", locale),
          label: t({ en: "Files", zh: "文件" }),
        }}
        css={pageColumn.list}
      >
        <PageHeader size="sm" title={path} />
        <VersionedFile
          file={file}
          href={getLocalePath(href, locale)}
          agentNames={agentNames}
        />
      </NavigationStack>
    </TeamTextSeed>
  );
}
