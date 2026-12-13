import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Section } from "@tuja/ui/components/section";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import { cluster } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/auth/require-page-session.ts";
import { PreferencesSettings } from "#src/settings/preferences-settings.tsx";
import { SignOutButton } from "#src/settings/sign-out-button.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Settings", zh: "设置" }) };
}

export default async function Page(props: PageProps) {
  const locale = validateLocale((await props.params).locale);
  await requirePageSession(locale, "/settings");
  return (
    <NavigationStack
      label={t({ en: "Settings", zh: "设置" })}
      css={pageColumn.settings}
    >
      <PageHeader size="sm" title={t({ en: "Settings", zh: "设置" })} />
      <PreferencesSettings />
      <Section
        level={2}
        look="heading"
        title={t({ en: "Account", zh: "账号" })}
      >
        <div css={cluster.tight}>
          <SignOutButton />
        </div>
      </Section>
    </NavigationStack>
  );
}
