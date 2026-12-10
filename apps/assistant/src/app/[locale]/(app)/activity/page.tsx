import { t } from "@tuja/i18n";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { NavigationStack } from "@tuja/ui/components/navigation-stack";
import { PageHeader } from "@tuja/ui/components/page-header";
import { Text } from "@tuja/ui/components/text";
import { stack } from "@tuja/ui/primitives/stack.stylex";
import type { Metadata } from "next";
import { readActivity } from "#src/assistant/activity/read-activity.ts";
import { ActivityView } from "#src/assistant/activity-page/activity-view.tsx";
import { requirePageSession } from "#src/assistant/auth/require-page-session.ts";
import { getUserScope } from "#src/assistant/db/get-user-scope.ts";
import { MailAccountsLink } from "#src/assistant/mail-accounts/mail-accounts-link.tsx";
import { readMailAccountHealth } from "#src/assistant/mail-accounts/read-mail-account-health.ts";
import { readReportSettings } from "#src/assistant/report/read-report-settings.ts";
import { fillTemplate } from "#src/assistant/shell/fill-template.tsx";
import { getDateLocale } from "#src/assistant/shell/get-date-locale.ts";
import { keepHyphenated } from "#src/assistant/shell/keep-hyphenated.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Activity", zh: "动态" }) };
}

function beforeOf(value: string | string[] | undefined) {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export default async function Page({
  params,
  searchParams,
}: PageProps & {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = validateLocale((await params).locale);
  const session = await requirePageSession(locale, "/activity");
  const scope = getUserScope(session);
  const now = new Date();
  const [settings, mailAccounts] = await Promise.all([
    readReportSettings(scope),
    readMailAccountHealth(scope),
  ]);
  const activity = await readActivity(scope, {
    before: beforeOf((await searchParams).before),
    now,
    timeZone: settings.timeZone,
  });

  const title = t({ en: "Activity", zh: "动态" });

  return (
    <NavigationStack label={title}>
      <div css={stack.group}>
        <PageHeader
          title={title}
          description={keepHyphenated(
            t({
              en: "What the assistant did in your mail account, calendar and to-dos, and why. Undo anything that is not what you want.",
              zh: "助手在你的邮箱账户、日历和待办里做了什么、为什么这样做。不合你意的都可以撤销。",
            }),
          )}
        />
        {activity.entries.length === 0 ? (
          <Text as="p" tone="muted">
            {mailAccounts.connected === 0
              ? fillTemplate(
                  t({
                    en: "Nothing yet. Once you connect a mail account in {mailAccounts}, this page lists each run that files your mail or writes the morning report, with what it changed and why.",
                    zh: "还没有记录。在{mailAccounts}中连接邮箱账户后，助手每次整理邮件或写晨报都会列在这里，写明改了什么、为什么。",
                  }),
                  {
                    mailAccounts: <MailAccountsLink />,
                  },
                )
              : t({
                  en: "Nothing yet. This page lists each run that files your mail or writes the morning report, with what it changed and why.",
                  zh: "还没有记录。助手每次整理邮件或写晨报都会列在这里，写明改了什么、为什么。",
                })}
          </Text>
        ) : (
          <ActivityView
            entries={activity.entries}
            earlier={activity.earlier}
            now={now}
            place={{
              timeZone: settings.timeZone,
              locale,
              dateLocale: await getDateLocale(locale),
            }}
            reconnect={mailAccounts.reconnect}
          />
        )}
      </div>
    </NavigationStack>
  );
}
