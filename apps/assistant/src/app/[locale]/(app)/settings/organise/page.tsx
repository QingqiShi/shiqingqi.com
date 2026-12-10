import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { requirePageSession } from "#src/assistant/auth/require-page-session.ts";
import { getUserScope } from "#src/assistant/db/get-user-scope.ts";
import { userSettings } from "#src/assistant/db/schema.ts";
import { ConnectMailAccountFirst } from "#src/assistant/mail-accounts/connect-mail-account-first.tsx";
import { readMailAccountHealth } from "#src/assistant/mail-accounts/read-mail-account-health.ts";
import { OrganiseInstructionsForm } from "#src/assistant/settings/organise-instructions-form.tsx";
import { OrganiseToggle } from "#src/assistant/settings/organise-toggle.tsx";
import { SettingsSection } from "#src/assistant/settings/settings-section.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Organise", zh: "整理" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  const session = await requirePageSession(locale, "/settings/organise");
  const scope = getUserScope(session);
  const [organise, mailAccounts] = await Promise.all([
    scope.db
      .select({
        enabled: userSettings.organiseEnabled,
        instructions: userSettings.organiseInstructions,
      })
      .from(userSettings)
      .where(eq(userSettings.userId, session.userId))
      .then((rows) => rows.at(0)),
    readMailAccountHealth(scope),
  ]);

  return (
    <SettingsSection
      level={2}
      title={t({ en: "Organise", zh: "整理" })}
      description={t({
        en: "The assistant files your mail into folders, so your inbox stays clear.",
        zh: "助手替你把邮件归入文件夹，让收件箱保持清爽。",
      })}
    >
      {mailAccounts.connected === 0 ? (
        <ConnectMailAccountFirst
          why={t({
            en: "Organise files the mail of your mail accounts, and none is connected yet.",
            zh: "“整理”处理的是你已连接邮箱账户里的邮件，而现在还没有连接任何邮箱账户。",
          })}
        />
      ) : (
        <OrganiseToggle initial={organise?.enabled ?? false} />
      )}
      <OrganiseInstructionsForm initial={organise?.instructions ?? ""} />
    </SettingsSection>
  );
}
