import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { apiKeyStore } from "#src/api-keys/api-key-store.ts";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { getAgentsDb } from "#src/db/get-agents-db.ts";
import { registeredAgents } from "#src/integration/registered-agents.ts";
import { inProject } from "#src/projects/in-project.ts";
import { DeleteAccountButton } from "#src/settings/delete-account-button.tsx";
import { DeletedList } from "#src/settings/deleted-list.tsx";
import { PreferencesSettings } from "#src/settings/preferences-settings.tsx";
import { SignOutButton } from "#src/settings/sign-out-button.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Settings", zh: "设置" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  const { projectId } = await requirePageSession(locale, "/settings");
  const { agents, keys } = await inProject(
    getAgentsDb(),
    projectId,
    async (scope) => ({
      agents: await registeredAgents.listDeleted(scope),
      keys: await apiKeyStore.listDeleted(scope),
    }),
  );
  const day = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const on = (date: Date | null) => day.format(date ?? undefined);
  const agent = t({ en: "Agent", zh: "智能体" });
  const deleted = [
    ...agents.map(({ harness, app, deletedAt }) => ({
      kind: "agents" as const,
      id: harness.id,
      name: harness.name[locale],
      detail: `${agent} · ${harness.app[locale] || app} · ${on(deletedAt)}`,
    })),
    ...keys.map(({ id, app, ending, deletedAt }) => ({
      kind: "keys" as const,
      id,
      name: app,
      detail: `Key · agents_…${ending} · ${on(deletedAt)}`,
    })),
  ];
  const title = t({ en: "Settings", zh: "设置" });
  return (
    <NavigationStack
      label={title}
      css={pageColumn.settings}
      back={{
        href: getLocalePath("/", locale),
        label: t({ en: "Agents", zh: "智能体" }),
      }}
    >
      <PageHeader title={title} />
      <PreferencesSettings />
      {deleted.length === 0 ? null : (
        <Section
          level={2}
          title={t({ en: "Deleted", zh: "已删除" })}
          description={t({
            en: "Your apps can use none of these until you restore them. An agent keeps its texts and their history.",
            zh: "恢复之前，你的 app 都用不了它们。智能体的文字和历史版本都还在。",
          })}
        >
          <DeletedList projectId={projectId} entries={deleted} />
        </Section>
      )}
      <Section level={2} title={t({ en: "Account", zh: "账号" })}>
        <div css={cluster.tight}>
          <SignOutButton />
          <DeleteAccountButton />
        </div>
      </Section>
    </NavigationStack>
  );
}
