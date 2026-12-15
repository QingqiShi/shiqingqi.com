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
import { RISK_POLICY_PATH } from "#src/fund/files/check-file-path.ts";
import { VersionedFile } from "#src/fund/ui/versioned-file.tsx";
import { loadAgentNames } from "#src/fund/views/load-agent-names.ts";
import { loadVersionedFile } from "#src/fund/views/load-versioned-file.ts";
import { versionParam } from "#src/fund/views/version-param.ts";
import { loadTeamTextSeed } from "#src/translation/load-team-text-seed.ts";
import { TeamTextSeed } from "#src/translation/team-text-seed.tsx";

const PATH = "/risk/policy";

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Former risk policy", zh: "以前的风险政策" }) };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ version?: string | string[] }>;
}) {
  const locale = validateLocale((await params).locale);
  await requirePageSession(locale, PATH);
  const version = versionParam((await searchParams).version);
  const db = getFundDb();
  const [policy, agentNames] = await Promise.all([
    loadVersionedFile(db, fundBlobStore(), RISK_POLICY_PATH, version, {
      archivedOnly: true,
    }),
    loadAgentNames(db),
  ]);
  if (policy === null) notFound();

  const seed = await loadTeamTextSeed(locale, policy);
  const title = t({ en: "Former risk policy", zh: "以前的风险政策" });
  return (
    <TeamTextSeed translations={seed}>
      <NavigationStack
        label={title}
        back={{
          href: getLocalePath("/risk", locale),
          label: t({ en: "Limits", zh: "限额" }),
        }}
        css={pageColumn.list}
      >
        <PageHeader
          size="sm"
          title={title}
          description={t({
            en: "The risk officer wrote it while every order needed their sign-off. The team no longer has a risk officer, and no one keeps this policy up to date: the limits replace it.",
            zh: "这是风控官在每笔订单都要签字时写的。团队现在没有风控官，也没有人再更新这份政策：限额取代了它。",
          })}
        />
        <VersionedFile
          file={policy}
          href={getLocalePath(PATH, locale)}
          agentNames={agentNames}
        />
      </NavigationStack>
    </TeamTextSeed>
  );
}
