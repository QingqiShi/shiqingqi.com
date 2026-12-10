import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import type { PageProps } from "@tuja/i18n/types";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { requirePageSession } from "#src/assistant/auth/require-page-session.ts";
import { getUserScope } from "#src/assistant/db/get-user-scope.ts";
import { readMailAccountHealth } from "#src/assistant/mail-accounts/read-mail-account-health.ts";
import { localClock } from "#src/assistant/report/due-report-date.ts";
import { readReportPreview } from "#src/assistant/report/read-report-preview.ts";
import { readReportSettings } from "#src/assistant/report/read-report-settings.ts";
import { ReportPreviewView } from "#src/assistant/report-preview-page/report-preview-view.tsx";
import { getDateLocale } from "#src/assistant/shell/get-date-locale.ts";
import { PageWithBack } from "#src/assistant/shell/page-with-back.tsx";

export async function generateMetadata(props: PageProps): Promise<Metadata> {
  validateLocale((await props.params).locale);
  return { title: t({ en: "Morning report preview", zh: "晨报预览" }) };
}

export default async function Page({ params }: PageProps) {
  const locale = validateLocale((await params).locale);
  const session = await requirePageSession(locale, "/report-preview");
  const scope = getUserScope(session);
  const now = new Date();
  const [preview, settings, mailAccounts] = await Promise.all([
    readReportPreview(scope, now),
    readReportSettings(scope),
    readMailAccountHealth(scope),
  ]);
  return (
    <PageWithBack
      css={pageColumn.regular}
      label={t({ en: "Morning report preview", zh: "晨报预览" })}
      back={{
        href: getLocalePath("/settings/report", locale),
        label: t({ en: "Report and notifications", zh: "晨报与通知" }),
      }}
    >
      <ReportPreviewView
        preview={preview}
        today={localClock(now, settings.timeZone).date}
        timeZone={settings.timeZone}
        locale={locale}
        dateLocale={await getDateLocale(locale)}
        hasMailAccount={mailAccounts.connected > 0}
      />
    </PageWithBack>
  );
}
