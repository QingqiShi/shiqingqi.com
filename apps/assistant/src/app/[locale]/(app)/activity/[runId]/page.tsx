import { t } from "@tuja/i18n";
import { getLocalePath } from "@tuja/i18n/get-locale-path";
import { validateLocale } from "@tuja/i18n/validate-locale";
import { pageColumn } from "@tuja/ui/primitives/page-column.stylex";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requirePageSession } from "#src/assistant/auth/require-page-session.ts";
import { getUserScope } from "#src/assistant/db/get-user-scope.ts";
import { localClock } from "#src/assistant/report/due-report-date.ts";
import { readReportSettings } from "#src/assistant/report/read-report-settings.ts";
import { readRun } from "#src/assistant/run-page/read-run.ts";
import { RunPageView } from "#src/assistant/run-page/run-page-view.tsx";
import { getDateLocale } from "#src/assistant/shell/get-date-locale.ts";
import { PageWithBack } from "#src/assistant/shell/page-with-back.tsx";

interface Props {
  params: Promise<{ locale: string; runId: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  validateLocale((await params).locale);
  return { title: t({ en: "Run details", zh: "运行详情" }) };
}

export default async function Page({ params }: Props) {
  const { locale: rawLocale, runId } = await params;
  const locale = validateLocale(rawLocale);
  const session = await requirePageSession(locale, `/activity/${runId}`);
  if (!z.uuid().safeParse(runId).success) notFound();
  const scope = getUserScope(session);
  const now = new Date();
  const [run, settings, dateLocale] = await Promise.all([
    readRun(scope, runId, now),
    readReportSettings(scope),
    getDateLocale(locale),
  ]);
  if (!run) notFound();
  return (
    <PageWithBack
      css={pageColumn.regular}
      label={t({ en: "Run details", zh: "运行详情" })}
      back={{
        href: getLocalePath("/activity", locale),
        label: t({ en: "Activity", zh: "动态" }),
      }}
    >
      <RunPageView
        run={run}
        place={{
          today: localClock(now, settings.timeZone).date,
          timeZone: settings.timeZone,
          locale,
          dateLocale,
        }}
      />
    </PageWithBack>
  );
}
