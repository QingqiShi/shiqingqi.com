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
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { FIRST_PARTY_PROJECT_ID } from "#src/projects/first-party-project-id.ts";
import { DeleteAccountButton } from "#src/settings/delete-account-button.tsx";
import { PreferencesSettings } from "#src/settings/preferences-settings.tsx";
import { SignOutButton } from "#src/settings/sign-out-button.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Settings", zh: "设置" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  const { projectId } = await requirePageSession(locale, "/settings");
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
      <Section level={2} title={t({ en: "Account", zh: "账号" })}>
        <div css={cluster.tight}>
          <SignOutButton />
          <DeleteAccountButton
            projectId={projectId}
            keepsAgents={projectId === FIRST_PARTY_PROJECT_ID}
          />
        </div>
      </Section>
    </NavigationStack>
  );
}
